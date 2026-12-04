import type { AudioEngine } from './audio';
import {
  AEGIS_T,
  ARENA,
  BLINK_DUR,
  BOMB_R,
  COMBO_WINDOW,
  ECHO_R,
  FOCUS_T,
  PAD,
  PLAYER_R,
  SHARD_OD,
  SHOCK_R,
  WIND_K,
  A_BURST,
  A_CHARGE,
  A_SUMMON,
  S_ACT,
  S_MOVE,
  S_RECOVER,
  S_WINDUP,
} from './constants';
import { ENEMY_DEFS, makeEnemy } from './enemies';
import type { Enemy, EnemyType } from './enemies';
import { Input } from './input';
import type { BlinkRequest } from './input';
import { Effects, P_DOT } from './particles';
import { Renderer } from './render';
import { loadSave, writeSave } from './storage';
import { makePlayer } from './types';
import type { Banner, Blast, Bullet, Dash, HudState, Phase, Player, Rift, RunStats, Shard } from './types';
import { BASE_STATS, computeStats, rollUpgrades } from './upgrades';
import type { Stats, UpgradeDef, UpgradeLevels } from './upgrades';
import { TAU, angleLerp, clamp, clampView, damp, distToSeg, rand, randAngle, randInt, rayToBounds } from './util';
import { WAVE_HINTS, armorChance, buildWave, eliteChance } from './waves';
import type { WavePlan } from './waves';

type WaveState = 'intro' | 'active' | 'cleared';
type KillSource = 'blink' | 'shock' | 'arc' | 'reflect' | 'bomb' | 'echo' | 'doom';

const PLAYER_COLOR = '#3df2ff';
const GOLD = '#ffd23d';
const LUNGE_SPEED = 660;
const BOSS_CHARGE_SPEED = 1150;
const MULTI_NAMES = ['', '', 'DOUBLE', 'TRIPLE', 'QUAD', 'PENTA'];

/**
 * The simulation. Owns all game state and advances it from `update`; `Renderer` reads it.
 * React only hears about it through the `on*` callbacks.
 */
export class Game {
  readonly input = new Input();
  readonly fx = new Effects();
  /** Debug: the player takes no damage. Used by the automated smoke test. */
  god = false;
  /** Debug: how many times the player was hurt, by source. Read by the smoke test. */
  debug: Record<string, number> = {};

  phase: Phase = 'title';

  // View
  vw = 1280;
  vh = 720;
  dpr = 1;
  scale = 1;
  pw = 1280;
  ph = 720;
  cam = { x: ARENA.w / 2, y: ARENA.h / 2 };
  /** Real time in seconds, for purely visual animation. */
  clock = 0;

  // World
  player: Player = makePlayer();
  stats: Stats = BASE_STATS;
  upgrades: UpgradeLevels = {};
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  shards: Shard[] = [];
  rifts: Rift[] = [];
  blasts: Blast[] = [];
  boss: Enemy | null = null;

  // Run
  score = 0;
  combo = 0;
  comboT = 0;
  bestCombo = 0;
  kills = 0;
  bestMulti = 0;
  time = 0;
  blinks = 0;
  wave = 0;
  plan: WavePlan | null = null;
  waveState: WaveState = 'intro';
  waveT = 0;
  overdrive = 0;
  odActive = 0;
  odDur = 5;
  choices: UpgradeDef[] = [];

  // Feel
  timeScale = 1;
  slowT = 0;
  freeze = 0;
  trauma = 0;
  flash = 0;
  /** 0 = damage (red), 1 = white. */
  flashKind = 0;
  banner: Banner | null = null;

  onHud: ((h: HudState) => void) | null = null;
  onPhase: ((p: Phase) => void) | null = null;
  onChoices: ((c: UpgradeDef[], levels: UpgradeLevels) => void) | null = null;
  onGameOver: ((s: RunStats, newBest: boolean) => void) | null = null;

  private readonly canvas: HTMLCanvasElement | null;
  private renderer: Renderer | null = null;
  private raf = 0;
  private last = 0;
  private running = false;
  private nextId = 1;
  private camAX = 0;
  private camAY = 0;
  private spawnT = 0;
  private flawless = true;
  private vacuum = false;
  private dying = 0;
  private ambT = 0;
  private shardStreak = 0;
  private shardStreakT = 0;
  private blastMade = false;
  private hudKey = '';

  constructor(canvas: HTMLCanvasElement | null, private readonly audio: AudioEngine) {
    this.canvas = canvas;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) this.renderer = new Renderer(ctx);
    }
  }

  // ------------------------------------------------------------------ lifecycle

  startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Advance and render one frame. The browser loop calls this; tests can call it directly. */
  step(dt: number): void {
    this.update(dt);
    this.draw();
  }

  resize(w: number, h: number, dpr: number): void {
    this.vw = Math.max(1, w);
    this.vh = Math.max(1, h);
    this.dpr = dpr;
    this.pw = Math.round(this.vw * dpr);
    this.ph = Math.round(this.vh * dpr);
    if (this.canvas) {
      this.canvas.width = this.pw;
      this.canvas.height = this.ph;
    }
    // Keep the visible area of the arena roughly constant across screen sizes.
    this.scale = clamp(Math.sqrt((this.vw * this.vh) / (1280 * 720)) * 0.92, 0.5, 2.4);
  }

  startRun(): void {
    this.clearWorld();
    this.upgrades = {};
    this.stats = computeStats(this.upgrades);
    const p = (this.player = makePlayer());
    p.x = ARENA.w / 2;
    p.y = ARENA.h / 2;
    p.hp = this.stats.maxHp;
    p.charges = this.stats.maxCharges;

    this.score = 0;
    this.combo = 0;
    this.comboT = 0;
    this.bestCombo = 0;
    this.kills = 0;
    this.bestMulti = 0;
    this.time = 0;
    this.blinks = 0;
    this.overdrive = 0;
    this.odActive = 0;
    this.timeScale = 1;
    this.slowT = 0;
    this.freeze = 0;
    this.trauma = 0;
    this.flash = 0;
    this.dying = 0;
    this.cam.x = p.x;
    this.cam.y = p.y;
    this.camAX = 0;
    this.camAY = 0;

    this.debug = {};
    this.input.clearBlinks();
    this.audio.setPaused(false);
    this.setPhase('playing');
    this.startWave(1);
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
      this.audio.setPaused(true);
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
      this.audio.setPaused(false);
    }
  }

  quitToTitle(): void {
    this.clearWorld();
    this.audio.setPaused(false);
    this.setPhase('title');
  }

  /** Debug: jump straight to a wave with the given upgrades. Used by the screenshot script. */
  debugWave(n: number, upgrades: UpgradeLevels = {}): void {
    this.clearWorld();
    this.upgrades = { ...upgrades };
    this.stats = computeStats(this.upgrades);
    const p = this.player;
    p.hp = this.stats.maxHp;
    p.charges = this.stats.maxCharges;
    if (this.phase !== 'playing') this.setPhase('playing');
    this.startWave(n);
  }

  chooseUpgrade(def: UpgradeDef): void {
    if (this.phase !== 'upgrade' || !this.choices.includes(def)) return;
    const p = this.player;
    this.upgrades[def.id] = (this.upgrades[def.id] ?? 0) + 1;
    this.stats = computeStats(this.upgrades);
    if (def.id === 'plating') p.hp = Math.min(this.stats.maxHp, p.hp + 1);
    if (def.id === 'cell') p.charges = Math.min(this.stats.maxCharges, p.charges + 1);
    if (def.id === 'aegis') {
      p.shield = true;
      p.shieldT = 0;
    }
    this.audio.play('upgrade');
    this.choices = [];
    this.setPhase('playing');
    this.startWave(this.wave + 1);
  }

  private setPhase(p: Phase): void {
    if (this.phase === p) return;
    this.phase = p;
    this.onPhase?.(p);
  }

  private clearWorld(): void {
    this.enemies = [];
    this.bullets = [];
    this.shards = [];
    this.rifts = [];
    this.blasts = [];
    this.boss = null;
    this.plan = null;
    this.banner = null;
    this.choices = [];
    this.fx.clear();
  }

  // ------------------------------------------------------------------ frame

  private update(dtReal: number): void {
    this.clock += dtReal;
    this.input.update();

    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - dtReal * 1.9);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dtReal * 2.2);
    if (this.banner) {
      this.banner.t += dtReal;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }
    this.audio.intensity =
      this.phase !== 'playing' ? 0.1 : this.boss ? 1 : this.odActive > 0 ? 0.85 : 0.35;

    switch (this.phase) {
      case 'title':
        this.updateTitle(dtReal);
        break;
      case 'paused':
      case 'upgrade':
        break;
      case 'gameover':
        // Let the world keep drifting behind the results screen.
        this.simulate(dtReal * 0.35, dtReal);
        break;
      case 'playing':
        if (this.freeze > 0) {
          // Hit-stop: hold the frame, keep the camera settling.
          this.freeze -= dtReal;
          this.updateCamera(dtReal);
          break;
        }
        if (this.slowT > 0) {
          this.slowT -= dtReal;
          this.timeScale = damp(this.timeScale, 0.35, 16, dtReal);
        } else {
          this.timeScale = damp(this.timeScale, 1, 7, dtReal);
        }
        this.simulate(dtReal * this.timeScale, dtReal);
        break;
    }
  }

  private draw(): void {
    this.renderer?.draw(this);
  }

  private updateTitle(dt: number): void {
    this.cam.x = ARENA.w / 2 + Math.cos(this.clock * 0.12) * 320;
    this.cam.y = ARENA.h / 2 + Math.sin(this.clock * 0.09) * 200;
    this.ambT -= dt;
    if (this.ambT <= 0) {
      this.ambT = 0.07;
      const hw = this.vw / (2 * this.scale);
      const hh = this.vh / (2 * this.scale);
      const life = rand(2.5, 5);
      this.fx.parts.push({
        kind: P_DOT,
        x: this.cam.x + rand(-hw, hw),
        y: this.cam.y + rand(-hh, hh),
        vx: rand(-18, 18),
        vy: rand(-30, -6),
        life,
        max: life,
        size: rand(1.5, 3.5),
        color: Math.random() < 0.7 ? PLAYER_COLOR : '#ff3d71',
        drag: 0,
        rot: 0,
        vr: 0,
        r1: 0,
      });
    }
    this.fx.update(dt);
  }

  private simulate(dt: number, dtReal: number): void {
    const p = this.player;
    this.time += dt;

    if (this.combo > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) {
        this.combo = 0;
        this.comboT = 0;
      }
    }
    if (this.odActive > 0) {
      this.odActive -= dt;
      if (this.odActive <= 0) {
        this.odActive = 0;
        this.overdrive = 0;
      }
    }

    if (!p.dead) {
      this.updatePlayer(dt);
    } else if (this.phase === 'playing') {
      this.dying -= dtReal;
      if (this.dying <= 0) this.finishRun();
    }

    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateShards(dt);
    this.updateBlasts(dt);
    this.updateRifts(dt);
    if (!p.dead && this.phase === 'playing') this.updateWave(dt);
    this.fx.update(dt);
    this.updateCamera(dtReal);
    this.prune();
    this.emitHud();
  }

  private prune(): void {
    if (this.enemies.some((e) => e.dead)) this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.bullets.some((b) => b.dead)) this.bullets = this.bullets.filter((b) => !b.dead);
    if (this.shards.some((s) => s.dead)) this.shards = this.shards.filter((s) => !s.dead);
  }

  private updateCamera(dt: number): void {
    const p = this.player;
    this.camAX = damp(this.camAX, p.aimX * 90, 2.5, dt);
    this.camAY = damp(this.camAY, p.aimY * 90, 2.5, dt);
    const hw = this.vw / (2 * this.scale);
    const hh = this.vh / (2 * this.scale);
    const tx = clampView(p.x + this.camAX, hw, ARENA.w, 70);
    const ty = clampView(p.y + this.camAY, hh, ARENA.h, 70);
    this.cam.x = damp(this.cam.x, tx, 8, dt);
    this.cam.y = damp(this.cam.y, ty, 8, dt);
  }

  // ------------------------------------------------------------------ player

  private updatePlayer(dt: number): void {
    const p = this.player;
    const s = this.stats;
    const inp = this.input;

    if (p.invuln > 0) p.invuln -= dt;
    if (p.blinkCooldown > 0) p.blinkCooldown -= dt;
    if (p.hurtT > 0) p.hurtT -= dt;

    if (p.charges < s.maxCharges) {
      p.rechargeT += dt;
      if (p.rechargeT >= s.recharge) {
        p.rechargeT -= s.recharge;
        p.charges++;
        this.audio.play('charge');
      }
    } else {
      p.rechargeT = 0;
    }

    if (s.aegis > 0 && !p.shield) {
      p.shieldT -= dt;
      if (p.shieldT <= 0) {
        p.shield = true;
        this.audio.play('shieldUp');
        this.fx.ring(p.x, p.y, 10, 60, '#ffd98a', 0.4);
      }
    }

    // Aim: the cursor when the mouse is in use, otherwise the direction of travel.
    let ax = p.aimX;
    let ay = p.aimY;
    const mx = inp.moveX;
    const my = inp.moveY;
    const mm = Math.hypot(mx, my);
    if (inp.mouseFresh()) {
      const wx = (inp.mouseX - this.vw / 2) / this.scale + this.cam.x;
      const wy = (inp.mouseY - this.vh / 2) / this.scale + this.cam.y;
      const dx = wx - p.x;
      const dy = wy - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 10) {
        ax = dx / d;
        ay = dy / d;
      }
    } else if (mm > 0.2) {
      ax = mx / mm;
      ay = my / mm;
    }
    p.aimX = ax;
    p.aimY = ay;
    p.aimAngle = angleLerp(p.aimAngle, Math.atan2(ay, ax), 1 - Math.exp(-28 * dt));

    for (const req of inp.takeBlinks()) this.processBlink(req);

    if (p.dash) {
      const d = p.dash;
      d.px = p.x;
      d.py = p.y;
      d.t += dt;
      const k = Math.min(1, d.t / d.dur);
      const e = 1 - (1 - k) * (1 - k);
      p.x = d.sx + d.dx * d.dist * e;
      p.y = d.sy + d.dy * d.dist * e;
      this.fx.ghost(p.x, p.y, Math.atan2(d.dy, d.dx));
      this.blinkSweep(d);
      if (k >= 1) this.endDash();
    } else {
      p.vx = damp(p.vx, mx * s.speed, 16, dt);
      p.vy = damp(p.vy, my * s.speed, 16, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.blinkBuf > 0) {
        p.blinkBuf -= dt;
        if (this.tryBlink(p.bufX, p.bufY)) p.blinkBuf = 0;
      }
    }

    p.x = clamp(p.x, PAD + PLAYER_R, ARENA.w - PAD - PLAYER_R);
    p.y = clamp(p.y, PAD + PLAYER_R, ARENA.h - PAD - PLAYER_R);
  }

  private processBlink(req: BlinkRequest): void {
    const p = this.player;
    const inp = this.input;
    let dx = 0;
    let dy = 0;

    if (req.kind === 'mouse') {
      const wx = (inp.mouseX - this.vw / 2) / this.scale + this.cam.x;
      const wy = (inp.mouseY - this.vh / 2) / this.scale + this.cam.y;
      dx = wx - p.x;
      dy = wy - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        dx /= d;
        dy /= d;
      } else {
        dx = 0;
        dy = 0;
      }
    } else if (req.kind === 'auto') {
      // Touch tap: aim at the nearest enemy in range.
      let best = 520;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const ex = e.x - p.x;
        const ey = e.y - p.y;
        const d = Math.hypot(ex, ey);
        if (d < best && d > 1) {
          best = d;
          dx = ex / d;
          dy = ey / d;
        }
      }
    }

    if (dx === 0 && dy === 0) {
      if (req.kind === 'dir' && (req.dx !== 0 || req.dy !== 0)) {
        dx = req.dx;
        dy = req.dy;
      } else {
        const m = Math.hypot(inp.moveX, inp.moveY);
        if (m > 0.2) {
          dx = inp.moveX / m;
          dy = inp.moveY / m;
        } else {
          dx = p.aimX;
          dy = p.aimY;
        }
      }
    }

    if (!this.tryBlink(dx, dy)) {
      // Remember the request briefly so it fires as soon as a charge frees up.
      p.blinkBuf = 0.16;
      p.bufX = dx;
      p.bufY = dy;
    }
  }

  private tryBlink(dx: number, dy: number): boolean {
    const p = this.player;
    const s = this.stats;
    if (p.dead || p.dash || p.blinkCooldown > 0) return false;
    const free = this.odActive > 0;
    if (!free && p.charges <= 0) {
      this.audio.play('deny');
      return false;
    }
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      dx = p.aimX;
      dy = p.aimY;
    } else {
      dx /= len;
      dy /= len;
    }
    const m = PAD + PLAYER_R;
    const dist = Math.max(60, rayToBounds(p.x, p.y, dx, dy, s.blinkDist, m, m, ARENA.w - m, ARENA.h - m));
    p.dash = { t: 0, dur: BLINK_DUR, sx: p.x, sy: p.y, px: p.x, py: p.y, dx, dy, dist, hit: new Set(), kills: 0 };
    if (!free) p.charges--;
    this.blinks++;
    this.trauma = Math.min(1, this.trauma + 0.07);
    this.audio.play('blink');
    return true;
  }

  /** Everything the dash passed through this frame gets cut. */
  private blinkSweep(d: Dash): void {
    const p = this.player;
    const br = this.stats.bladeR;
    for (const e of this.enemies) {
      if (e.dead || d.hit.has(e.id)) continue;
      if (distToSeg(e.x, e.y, d.px, d.py, p.x, p.y) < br + e.r) {
        d.hit.add(e.id);
        this.fx.sparks(e.x, e.y, 6, '#ffffff', 380, d.dx, d.dy, 1.4);
        this.damageEnemy(e, 1, d.dx, d.dy, 'blink');
        if (!e.dead) {
          this.freeze = Math.max(this.freeze, e.type === 'boss' ? 0.03 : 0.045);
          this.trauma = Math.min(1, this.trauma + 0.12);
          // You may end a blink right on top of something that survived the cut.
          // A moment of safety lets you step away or blink again.
          p.invuln = Math.max(p.invuln, 0.35);
        }
      }
    }
    for (const b of this.bullets) {
      if (b.dead || b.friendly) continue;
      if (distToSeg(b.x, b.y, d.px, d.py, p.x, p.y) < br + b.r + 2) this.deflect(b);
    }
  }

  private deflect(b: Bullet): void {
    const m = this.stats.mirror;
    this.fx.sparks(b.x, b.y, 5, m > 0 ? PLAYER_COLOR : '#ff9aa5', 260);
    this.audio.play('deflect');
    if (m <= 0) {
      b.dead = true;
      this.addOverdrive(0.01);
      return;
    }
    b.friendly = true;
    b.dmg = m >= 2 ? 2 : 1;
    b.pierce = m >= 3;
    b.r = m >= 3 ? 9 : 7;
    b.life = 3;
    let ux = -b.vx;
    let uy = -b.vy;
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul;
    uy /= ul;
    let best = 700;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.x - b.x;
      const ey = e.y - b.y;
      const d = Math.hypot(ex, ey);
      if (d < best && d > 1) {
        best = d;
        ux = ex / d;
        uy = ey / d;
      }
    }
    const sp = ul * 2.2 + 200;
    b.vx = ux * sp;
    b.vy = uy * sp;
  }

  private endDash(): void {
    const p = this.player;
    const d = p.dash;
    if (!d) return;
    p.dash = null;
    // A short landing before the next blink; Overdrive removes it.
    p.blinkCooldown = this.odActive > 0 ? 0.06 : 0.1;
    p.invuln = Math.max(p.invuln, 0.1);
    p.vx = d.dx * this.stats.speed * 0.55;
    p.vy = d.dy * this.stats.speed * 0.55;
    this.fx.slash(d.sx, d.sy, p.x, p.y, this.odActive > 0 ? GOLD : PLAYER_COLOR, this.stats.bladeR * 0.9);

    if (d.kills >= 2) {
      this.score += d.kills * d.kills * 10 * this.multiplier();
      if (d.kills > this.bestMulti) this.bestMulti = d.kills;
      const name = d.kills < MULTI_NAMES.length ? MULTI_NAMES[d.kills] : `RAMPAGE x${d.kills}`;
      this.fx.text(p.x, p.y - 44, name, GOLD, 20 + Math.min(10, d.kills * 2), 1);
      this.audio.play('multi');
    }
    if (d.kills >= 3 && this.stats.focus > 0) {
      this.slowT = Math.max(this.slowT, FOCUS_T[this.stats.focus - 1]);
      p.charges = this.stats.maxCharges;
      p.rechargeT = 0;
      this.fx.text(p.x, p.y - 76, 'FLOW STATE', '#ffffff', 18, 1.1);
      this.fx.ring(p.x, p.y, 10, 150, '#ffffff', 0.5);
    }
    if (this.stats.echo > 0) {
      const r = ECHO_R[this.stats.echo - 1];
      this.blasts.push({ x: d.sx, y: d.sy, r, dmg: 1, delay: 0.45, total: 0.45, kind: 'echo', playerMade: true });
    }
  }

  private hurtPlayer(sx: number, sy: number, why: string): boolean {
    const p = this.player;
    if (this.god || p.dead || p.invuln > 0 || p.dash || this.phase !== 'playing') return false;
    this.debug[why] = (this.debug[why] ?? 0) + 1;

    const dx = p.x - sx;
    const dy = p.y - sy;
    const d = Math.hypot(dx, dy) || 1;

    if (p.shield) {
      p.shield = false;
      p.shieldT = AEGIS_T[Math.max(0, this.stats.aegis - 1)];
      p.invuln = 0.9;
      this.trauma = Math.min(1, this.trauma + 0.3);
      this.freeze = Math.max(this.freeze, 0.05);
      this.fx.ring(p.x, p.y, 16, 110, '#ffd98a', 0.4);
      this.fx.text(p.x, p.y - 40, 'BLOCKED', '#ffd98a', 18, 0.9);
      this.audio.play('shieldBreak');
      return true;
    }

    p.hp--;
    p.invuln = 1.6;
    p.hurtT = 0.35;
    p.vx = (dx / d) * 520;
    p.vy = (dy / d) * 520;
    this.combo = 0;
    this.comboT = 0;
    this.flawless = false;
    this.trauma = Math.min(1, this.trauma + 0.7);
    this.freeze = Math.max(this.freeze, 0.12);
    this.flash = 0.7;
    this.flashKind = 0;
    this.fx.sparks(p.x, p.y, 14, '#ff5c7a', 460);
    this.audio.play('hurt');
    if (p.hp <= 0) this.playerDie();
    return true;
  }

  private playerDie(): void {
    const p = this.player;
    p.dead = true;
    p.dash = null;
    p.hp = 0;
    this.dying = 1.5;
    this.slowT = 1.5;
    this.trauma = 1;
    this.freeze = 0.14;
    this.flash = 1;
    this.flashKind = 0;
    this.combo = 0;
    this.fx.burst(p.x, p.y, PLAYER_COLOR, 0, 0, 40, 26);
    this.fx.ring(p.x, p.y, 10, 280, '#ffffff', 0.7);
    this.audio.play('gameover');
    this.audio.play('explode');
  }

  private finishRun(): void {
    const stats: RunStats = {
      score: this.score,
      wave: this.wave,
      kills: this.kills,
      bestCombo: this.bestCombo,
      bestMulti: this.bestMulti,
      time: this.time,
      blinks: this.blinks,
      upgrades: { ...this.upgrades },
    };
    const save = loadSave();
    const newBest = stats.score > save.bestScore;
    if (newBest) save.bestScore = stats.score;
    if (stats.wave > save.bestWave) save.bestWave = stats.wave;
    writeSave(save);
    this.setPhase('gameover');
    this.onGameOver?.(stats, newBest);
  }

  private multiplier(): number {
    return Math.min(10, 1 + Math.floor(this.combo / 4));
  }

  private addOverdrive(v: number): void {
    if (this.odActive > 0) return;
    this.overdrive = Math.min(1, this.overdrive + v * (1 + 0.3 * this.stats.overclock));
    if (this.overdrive < 1) return;
    const p = this.player;
    this.odDur = 5 + 2 * this.stats.overclock;
    this.odActive = this.odDur;
    p.charges = this.stats.maxCharges;
    p.rechargeT = 0;
    this.trauma = Math.min(1, this.trauma + 0.3);
    this.fx.text(p.x, p.y - 50, 'OVERDRIVE', GOLD, 24, 1.2);
    this.fx.ring(p.x, p.y, 10, 220, GOLD, 0.6);
    this.audio.play('overdrive');
  }

  // ------------------------------------------------------------------ enemies

  private addEnemy(type: EnemyType, x: number, y: number): Enemy {
    const sm = this.plan ? this.plan.speedMul : 1;
    let hp: number | undefined;
    if (type === 'boss' && this.plan) hp = this.plan.bossHp;
    else if (type === 'brute') hp = ENEMY_DEFS.brute.hp + Math.floor(this.wave / 6);
    const e = makeEnemy(this.nextId++, type, x, y, sm, hp);
    if (type !== 'boss' && type !== 'brute' && type !== 'mite' && Math.random() < armorChance(this.wave)) {
      e.armor = this.wave > 11 && Math.random() < eliteChance(this.wave) ? 2 : 1;
      e.hp += e.armor;
      e.maxHp += e.armor;
    }
    this.enemies.push(e);
    if (type === 'boss') this.boss = e;
    return e;
  }

  private damageEnemy(e: Enemy, dmg: number, dx: number, dy: number, src: KillSource): void {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.12;
    if (e.hp <= 0) {
      this.killEnemy(e, dx, dy, src);
      return;
    }
    if (e.type === 'brute') {
      e.kx += dx * 420;
      e.ky += dy * 420;
      e.stagger = 0.45;
    } else if (e.type === 'boss') {
      e.kx += dx * 140;
      e.ky += dy * 140;
    } else {
      e.kx += dx * 260;
      e.ky += dy * 260;
      e.stagger = 0.25;
    }
    this.fx.sparks(e.x, e.y, 5, ENEMY_DEFS[e.type].color, 260, dx, dy, 2);
  }

  private killEnemy(e: Enemy, dx: number, dy: number, src: KillSource): void {
    if (e.dead) return;
    e.dead = true;
    const def = ENEMY_DEFS[e.type];
    const p = this.player;
    const s = this.stats;
    if (e === this.boss) this.boss = null;

    this.kills++;
    this.combo++;
    this.comboT = COMBO_WINDOW;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    this.score += def.score * this.multiplier();
    if (this.freeze < 0.09 && src !== 'doom') this.freeze = Math.min(0.09, this.freeze + (def.big ? 0.05 : 0.014));
    this.trauma = Math.min(1, this.trauma + (def.big ? 0.45 : 0.05));
    this.audio.play('kill', { combo: this.combo, big: def.big });
    this.fx.burst(e.x, e.y, def.color, dx, dy, e.r, def.big ? 22 : 9);

    for (let i = 0; i < def.shards; i++) {
      const a = randAngle();
      const sp = rand(120, 320);
      this.shards.push({
        x: e.x,
        y: e.y,
        vx: Math.cos(a) * sp + dx * 160,
        vy: Math.sin(a) * sp + dy * 160,
        age: 0,
        dead: false,
      });
    }
    this.addOverdrive(def.od);

    if (e.type === 'splitter') {
      for (let i = 0; i < 3; i++) {
        const a = randAngle();
        const m = this.addEnemy('mite', e.x + Math.cos(a) * 10, e.y + Math.sin(a) * 10);
        m.vx = Math.cos(a) * 420;
        m.vy = Math.sin(a) * 420;
      }
    } else if (e.type === 'bomber') {
      const made =
        src === 'blink' || src === 'shock' || src === 'arc' || src === 'reflect' || src === 'echo' ||
        (src === 'bomb' && this.blastMade);
      this.blasts.push({ x: e.x, y: e.y, r: BOMB_R, dmg: 2, delay: 0.05, total: 0.05, kind: 'bomb', playerMade: made });
    } else if (e.type === 'boss') {
      this.bossDeath(e);
    }

    if (src === 'blink') {
      // The core loop: a kill hands the charge straight back, so chains never run dry.
      if (p.dash) p.dash.kills++;
      if (this.odActive <= 0) p.charges = Math.min(s.maxCharges, p.charges + 1);
      if (s.shock > 0) {
        this.blasts.push({
          x: e.x,
          y: e.y,
          r: SHOCK_R[s.shock - 1],
          dmg: s.shock >= 3 ? 2 : 1,
          delay: 0.07,
          total: 0.07,
          kind: 'shock',
          playerMade: true,
        });
      }
      if (s.arc > 0) this.chain(e, s.arc);
    }

    if (s.wind > 0) {
      const need = WIND_K[s.wind - 1];
      p.windCount = Math.min(need, p.windCount + 1);
      if (p.windCount >= need && p.hp < s.maxHp) {
        p.hp++;
        p.windCount = 0;
        this.audio.play('heal');
        this.fx.text(p.x, p.y - 30, '+1 INTEGRITY', '#7dffb0', 16);
      }
    }
  }

  private chain(from: Enemy, n: number): void {
    const cands: { e: Enemy; d: number }[] = [];
    for (const o of this.enemies) {
      if (o.dead || o === from) continue;
      const d = Math.hypot(o.x - from.x, o.y - from.y);
      if (d < 300) cands.push({ e: o, d });
    }
    cands.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(n, cands.length); i++) {
      const { e: o, d } = cands[i];
      this.fx.arc(from.x, from.y, o.x, o.y);
      this.damageEnemy(o, 1, d > 0.01 ? (o.x - from.x) / d : 1, d > 0.01 ? (o.y - from.y) / d : 0, 'arc');
    }
    this.audio.play('zap');
  }

  private bossDeath(e: Enemy): void {
    this.trauma = 1;
    this.freeze = 0.2;
    this.flash = 1;
    this.flashKind = 1;
    this.slowT = Math.max(this.slowT, 1.2);
    this.audio.play('bossDie');
    this.fx.ring(e.x, e.y, 20, 520, '#ffffff', 0.9);
    this.fx.ring(e.x, e.y, 20, 320, ENEMY_DEFS.boss.color, 1.1);
    this.fx.dots(e.x, e.y, 40, '#ffd0d0', 700, 1.2);
    // Everything else pops in a staggered chain.
    let delay = 0.15;
    for (const o of this.enemies) {
      if (o.dead || o.doom >= 0) continue;
      o.doom = delay;
      delay += 0.06;
    }
    for (const b of this.bullets) {
      if (b.dead) continue;
      this.fx.sparks(b.x, b.y, 4, '#ff8a8a', 200);
      b.dead = true;
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const sm = this.plan ? this.plan.speedMul : 1;
    const list = this.enemies;
    const minX = PAD;
    const minY = PAD;
    const maxX = ARENA.w - PAD;
    const maxY = ARENA.h - PAD;

    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      e.age += dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.stagger > 0) e.stagger -= dt;

      if (e.doom >= 0) {
        e.doom -= dt;
        if (e.doom <= 0) this.killEnemy(e, Math.cos(e.seed), Math.sin(e.seed), 'doom');
        continue;
      }

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      // Desired velocity and how quickly the enemy turns toward it.
      let wx = 0;
      let wy = 0;
      let turn = e.stagger > 0 ? 1.5 : 5;

      switch (e.type) {
        case 'drone': {
          const w = Math.sin(e.age * 2.2 + e.seed) * 30;
          wx = nx * e.speed - ny * w;
          wy = ny * e.speed + nx * w;
          break;
        }
        case 'mite': {
          const w = Math.sin(e.age * 7 + e.seed) * 70;
          wx = nx * e.speed - ny * w;
          wy = ny * e.speed + nx * w;
          break;
        }
        case 'splitter': {
          const w = Math.sin(e.age * 1.6 + e.seed) * 26;
          wx = nx * e.speed - ny * w;
          wy = ny * e.speed + nx * w;
          break;
        }
        case 'brute':
          turn = e.stagger > 0 ? 1.5 : 3;
          wx = nx * e.speed;
          wy = ny * e.speed;
          break;
        case 'darter': {
          if (e.state === S_MOVE) {
            wx = nx * e.speed * 0.85;
            wy = ny * e.speed * 0.85;
            e.stateT -= dt;
            if (e.stateT <= 0 && dist < 430 && !p.dead) {
              e.state = S_WINDUP;
              e.stateT = 0.6;
              e.dirX = nx;
              e.dirY = ny;
            }
          } else if (e.state === S_WINDUP) {
            turn = 9;
            if (e.stateT > 0.18) {
              e.dirX = nx;
              e.dirY = ny;
            }
            e.stateT -= dt;
            if (e.stateT <= 0) {
              e.state = S_ACT;
              e.stateT = 0.42;
              e.vx = e.dirX * LUNGE_SPEED * sm;
              e.vy = e.dirY * LUNGE_SPEED * sm;
              this.audio.play('lunge');
            }
          } else if (e.state === S_ACT) {
            turn = 40;
            wx = e.dirX * LUNGE_SPEED * sm;
            wy = e.dirY * LUNGE_SPEED * sm;
            e.stateT -= dt;
            if (e.stateT <= 0) {
              e.state = S_RECOVER;
              e.stateT = 0.9;
            }
          } else {
            turn = 4;
            wx = nx * e.speed * 0.35;
            wy = ny * e.speed * 0.35;
            e.stateT -= dt;
            if (e.stateT <= 0) {
              e.state = S_MOVE;
              e.stateT = rand(0.4, 1.2);
            }
          }
          break;
        }
        case 'spitter': {
          if (e.state === S_MOVE) {
            if (dist > 520) {
              wx = nx * e.speed;
              wy = ny * e.speed;
            } else if (dist < 340) {
              wx = -nx * e.speed;
              wy = -ny * e.speed;
            } else {
              wx = -ny * e.speed * 0.7 * e.aux;
              wy = nx * e.speed * 0.7 * e.aux;
              if (Math.random() < dt * 0.25) e.aux = -e.aux;
            }
            e.stateT -= dt;
            if (e.stateT <= 0 && dist < 780 && !p.dead) {
              e.state = S_WINDUP;
              e.stateT = 0.45;
            }
          } else {
            turn = 8;
            e.stateT -= dt;
            if (e.stateT <= 0) {
              const sp = 290 * sm;
              this.bullets.push({
                x: e.x + nx * e.r,
                y: e.y + ny * e.r,
                vx: nx * sp,
                vy: ny * sp,
                r: 6,
                life: 4.5,
                friendly: false,
                pierce: false,
                dmg: 1,
                dead: false,
              });
              this.audio.play('shoot');
              e.state = S_MOVE;
              e.stateT = rand(1.6, 2.5);
            }
          }
          break;
        }
        case 'bomber': {
          if (e.state === S_MOVE) {
            wx = nx * e.speed;
            wy = ny * e.speed;
            if (dist < 105 && !p.dead) {
              e.state = S_WINDUP;
              e.stateT = 0.75;
            }
          } else {
            turn = 10;
            e.stateT -= dt;
            if (e.stateT <= 0) {
              // Self-detonation: no score, and it hurts everyone nearby.
              e.dead = true;
              this.blasts.push({ x: e.x, y: e.y, r: BOMB_R, dmg: 2, delay: 0, total: 0, kind: 'bomb', playerMade: false });
            }
          }
          break;
        }
        case 'boss':
          // The boss steers itself; its velocity is already final.
          this.updateBoss(e, dt, nx, ny, sm);
          turn = 0;
          break;
      }

      if (turn > 0) {
        e.vx = damp(e.vx, wx, turn, dt);
        e.vy = damp(e.vy, wy, turn, dt);
      }
      e.x += (e.vx + e.kx) * dt;
      e.y += (e.vy + e.ky) * dt;
      e.kx = damp(e.kx, 0, 6, dt);
      e.ky = damp(e.ky, 0, 6, dt);
      e.x = clamp(e.x, minX + e.r, maxX - e.r);
      e.y = clamp(e.y, minY + e.r, maxY - e.r);

      if (!p.dead && e.age > 0.3 && dist < e.r + PLAYER_R - 3) this.hurtPlayer(e.x, e.y, e.type);
    }

    // Soft separation so swarms spread out instead of stacking.
    const push = Math.min(1, dt * 12) * 0.5;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead || a.type === 'boss') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || b.type === 'boss') continue;
        const sx = b.x - a.x;
        const sy = b.y - a.y;
        const min = a.r + b.r + 4;
        const d2 = sx * sx + sy * sy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const k = ((min - d) * push) / d;
        a.x -= sx * k;
        a.y -= sy * k;
        b.x += sx * k;
        b.y += sy * k;
      }
    }
  }

  /** Boss AI. Writes the boss's velocity directly; returns via the enemy's vx/vy. */
  private updateBoss(e: Enemy, dt: number, nx: number, ny: number, sm: number): void {
    const p = this.player;
    const lvl = this.plan ? this.plan.bossLevel : 0;

    if (e.state === S_MOVE) {
      e.vx = damp(e.vx, nx * e.speed, 2.5, dt);
      e.vy = damp(e.vy, ny * e.speed, 2.5, dt);
      e.stateT -= dt;
      if (e.stateT <= 0 && !p.dead) {
        e.aux = e.aux2 = (e.aux2 + 1) % (lvl >= 1 ? 4 : 3);
        e.state = S_WINDUP;
        e.stateT = e.aux === A_CHARGE ? 0.95 : 0.55;
        e.dirX = nx;
        e.dirY = ny;
      }
      return;
    }

    if (e.state === S_WINDUP) {
      e.vx = damp(e.vx, 0, 5, dt);
      e.vy = damp(e.vy, 0, 5, dt);
      if (e.aux === A_CHARGE && e.stateT > 0.3) {
        e.dirX = nx;
        e.dirY = ny;
      }
      e.stateT -= dt;
      if (e.stateT > 0) return;

      e.state = S_ACT;
      if (e.aux === A_BURST) {
        e.stateT = 0.42;
        e.aux3 = 3 + Math.min(2, lvl);
        this.fireRing(e, 0, lvl, sm);
      } else if (e.aux === A_CHARGE) {
        e.stateT = 0.75;
        this.audio.play('lunge');
      } else if (e.aux === A_SUMMON) {
        const n = 5 + lvl * 2;
        for (let i = 0; i < n; i++) {
          const a = (i * TAU) / n + e.seed;
          const x = clamp(e.x + Math.cos(a) * 170, PAD + 40, ARENA.w - PAD - 40);
          const y = clamp(e.y + Math.sin(a) * 170, PAD + 40, ARENA.h - PAD - 40);
          this.rifts.push({ x, y, type: i % 3 === 0 ? 'darter' : 'drone', t: 0, dur: 0.7, boss: false });
        }
        e.state = S_RECOVER;
        e.stateT = 0.7;
      } else {
        e.stateT = 2.6;
        e.aux3 = 0;
      }
      return;
    }

    if (e.state === S_ACT) {
      if (e.aux === A_BURST) {
        e.vx = damp(e.vx, 0, 4, dt);
        e.vy = damp(e.vy, 0, 4, dt);
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.aux3--;
          if (e.aux3 > 0) {
            this.fireRing(e, e.aux3 * 0.2, lvl, sm);
            e.stateT = 0.42;
          } else {
            e.state = S_RECOVER;
            e.stateT = 0.9;
          }
        }
      } else if (e.aux === A_CHARGE) {
        e.vx = e.dirX * BOSS_CHARGE_SPEED;
        e.vy = e.dirY * BOSS_CHARGE_SPEED;
        e.stateT -= dt;
        const wall = e.x - e.r <= PAD + 1 || e.x + e.r >= ARENA.w - PAD - 1 || e.y - e.r <= PAD + 1 || e.y + e.r >= ARENA.h - PAD - 1;
        if (e.stateT <= 0 || wall) {
          e.state = S_RECOVER;
          e.stateT = 1.1;
          this.trauma = Math.min(1, this.trauma + 0.25);
        }
      } else {
        // Spiral stream.
        e.vx = damp(e.vx, 0, 4, dt);
        e.vy = damp(e.vy, 0, 4, dt);
        e.stateT -= dt;
        e.aux3 -= dt;
        if (e.aux3 <= 0) {
          e.aux3 = 0.09;
          const base = e.age * 2.6;
          for (let k = 0; k < 3; k++) {
            const a = base + (k * TAU) / 3;
            this.fireBullet(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a), Math.sin(a), 215 * sm);
          }
        }
        if (e.stateT <= 0) {
          e.state = S_RECOVER;
          e.stateT = 0.9;
        }
      }
      return;
    }

    // Recover.
    e.vx = damp(e.vx, 0, 4, dt);
    e.vy = damp(e.vy, 0, 4, dt);
    e.stateT -= dt;
    if (e.stateT <= 0) {
      e.state = S_MOVE;
      e.stateT = rand(1, 1.6);
    }
  }

  private fireBullet(x: number, y: number, ux: number, uy: number, speed: number): void {
    this.bullets.push({ x, y, vx: ux * speed, vy: uy * speed, r: 6, life: 5, friendly: false, pierce: false, dmg: 1, dead: false });
  }

  private fireRing(e: Enemy, offset: number, lvl: number, sm: number): void {
    const n = 12 + lvl * 2;
    for (let i = 0; i < n; i++) {
      const a = offset + (i * TAU) / n;
      this.fireBullet(e.x + Math.cos(a) * e.r, e.y + Math.sin(a) * e.r, Math.cos(a), Math.sin(a), 215 * sm);
    }
    this.audio.play('shoot');
  }

  // ------------------------------------------------------------------ bullets, shards, blasts

  private updateBullets(dt: number): void {
    const p = this.player;
    for (const b of this.bullets) {
      if (b.dead) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < PAD || b.x > ARENA.w - PAD || b.y < PAD || b.y > ARENA.h - PAD) {
        b.dead = true;
        continue;
      }
      if (b.friendly) {
        for (const e of this.enemies) {
          if (e.dead) continue;
          const rr = e.r + b.r + 4;
          const ex = e.x - b.x;
          const ey = e.y - b.y;
          if (ex * ex + ey * ey < rr * rr) {
            const sp = Math.hypot(b.vx, b.vy) || 1;
            this.damageEnemy(e, b.dmg, b.vx / sp, b.vy / sp, 'reflect');
            if (!b.pierce) {
              b.dead = true;
              break;
            }
          }
        }
      } else if (!p.dead && !p.dash) {
        const rr = b.r + PLAYER_R - 3;
        const ex = p.x - b.x;
        const ey = p.y - b.y;
        if (ex * ex + ey * ey < rr * rr) {
          // Bullets that overlap the player while they are still blinking from a hit just fizzle.
          if (!this.hurtPlayer(b.x, b.y, 'bullet') && p.invuln > 0) {
            b.dead = true;
            this.fx.sparks(b.x, b.y, 3, '#ff9aa5', 160);
          }
        }
      }
    }
  }

  private updateShards(dt: number): void {
    const p = this.player;
    const s = this.stats;
    const reach = this.vacuum ? 4000 : 150 * (1 + 0.8 * s.magnet);
    if (this.shardStreakT > 0) {
      this.shardStreakT -= dt;
      if (this.shardStreakT <= 0) this.shardStreak = 0;
    }
    for (const sh of this.shards) {
      if (sh.dead) continue;
      sh.age += dt;
      const dx = p.x - sh.x;
      const dy = p.y - sh.y;
      const d = Math.hypot(dx, dy) || 1;
      if (!p.dead && (this.vacuum || (sh.age > 0.3 && d < reach))) {
        const sp = Math.min(900, 260 + sh.age * 500);
        sh.vx = damp(sh.vx, (dx / d) * sp, 12, dt);
        sh.vy = damp(sh.vy, (dy / d) * sp, 12, dt);
      } else {
        sh.vx = damp(sh.vx, 0, 3, dt);
        sh.vy = damp(sh.vy, 0, 3, dt);
      }
      sh.x = clamp(sh.x + sh.vx * dt, PAD + 6, ARENA.w - PAD - 6);
      sh.y = clamp(sh.y + sh.vy * dt, PAD + 6, ARENA.h - PAD - 6);
      if (!p.dead && d < 24) {
        sh.dead = true;
        this.score += 5 * this.multiplier();
        this.addOverdrive(SHARD_OD);
        this.shardStreak++;
        this.shardStreakT = 0.6;
        this.audio.play('shard', { n: this.shardStreak });
        this.fx.sparks(sh.x, sh.y, 2, GOLD, 160);
      } else if (sh.age > 14) {
        sh.dead = true;
      }
    }
  }

  private updateBlasts(dt: number): void {
    const p = this.player;
    const keep: Blast[] = [];
    for (let i = 0; i < this.blasts.length; i++) {
      const b = this.blasts[i];
      if (b.delay > 0) {
        b.delay -= dt;
        if (b.delay > 0) {
          keep.push(b);
          continue;
        }
      }
      const color = b.kind === 'bomb' ? '#ff7a45' : b.kind === 'echo' ? '#c9a6ff' : '#bff6ff';
      this.fx.ring(b.x, b.y, b.r * 0.25, b.r, color, 0.32);
      this.fx.dots(b.x, b.y, b.kind === 'bomb' ? 14 : 6, color, b.r * 3, 0.5);
      if (b.kind === 'bomb') {
        this.audio.play('explode');
        this.trauma = Math.min(1, this.trauma + 0.35);
      } else {
        this.audio.play('shock');
        this.trauma = Math.min(1, this.trauma + 0.06);
      }
      this.blastMade = b.playerMade;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const d = Math.hypot(dx, dy);
        if (d < b.r + e.r) this.damageEnemy(e, b.dmg, d > 0.01 ? dx / d : 1, d > 0.01 ? dy / d : 0, b.kind);
      }
      if (!b.playerMade && !p.dead && Math.hypot(p.x - b.x, p.y - b.y) < b.r + PLAYER_R * 0.5) {
        this.hurtPlayer(b.x, b.y, 'bomb');
      }
    }
    this.blasts = keep;
  }

  // ------------------------------------------------------------------ waves

  private updateRifts(dt: number): void {
    if (this.rifts.length === 0) return;
    const keep: Rift[] = [];
    for (const r of this.rifts) {
      r.t += dt;
      if (r.t >= r.dur) {
        this.addEnemy(r.type, r.x, r.y);
        if (r.boss) this.trauma = Math.min(1, this.trauma + 0.5);
      } else {
        keep.push(r);
      }
    }
    this.rifts = keep;
  }

  private aliveCount(): number {
    let n = this.rifts.length;
    for (const e of this.enemies) if (!e.dead) n++;
    return n;
  }

  private spawnPoint(minD: number, maxD: number): { x: number; y: number } {
    const p = this.player;
    let x = p.x;
    let y = p.y;
    for (let i = 0; i < 10; i++) {
      const a = randAngle();
      const d = rand(minD, maxD);
      x = clamp(p.x + Math.cos(a) * d, PAD + 70, ARENA.w - PAD - 70);
      y = clamp(p.y + Math.sin(a) * d, PAD + 70, ARENA.h - PAD - 70);
      if (Math.hypot(x - p.x, y - p.y) >= minD * 0.75) break;
    }
    return { x, y };
  }

  private startWave(n: number): void {
    this.wave = n;
    this.plan = buildWave(n);
    this.waveState = 'intro';
    this.waveT = 0;
    this.flawless = true;
    this.vacuum = false;
    const boss = this.plan.boss;
    this.banner = {
      title: `WAVE ${n}`,
      sub: boss ? 'WARDEN INBOUND' : (WAVE_HINTS[n] ?? ''),
      t: 0,
      dur: boss ? 2.6 : 2.1,
      color: boss ? '#ff5c7a' : '#e6f4ff',
    };
    this.audio.play(boss ? 'bossWarn' : 'waveStart');
  }

  private updateWave(dt: number): void {
    const plan = this.plan;
    if (!plan) return;
    this.waveT += dt;

    if (this.waveState === 'intro') {
      if (this.waveT < 1.5) return;
      this.waveState = 'active';
      this.spawnT = plan.boss ? 6 : 0.2;
      if (plan.boss) {
        const c = this.spawnPoint(560, 720);
        this.rifts.push({ x: c.x, y: c.y, type: 'boss', t: 0, dur: 1.8, boss: true });
      }
      return;
    }

    if (this.waveState === 'active') {
      this.spawnT -= dt;
      const alive = this.aliveCount();
      if (plan.queue.length > 0 && this.spawnT <= 0 && alive < plan.maxAlive) {
        const n = Math.max(1, Math.min(plan.burst + randInt(-1, 1), plan.queue.length, plan.maxAlive - alive));
        // Later waves attack from several directions at once.
        const clusters = Math.min(3, 1 + Math.floor(this.wave / 6));
        for (let c = 0; c < clusters; c++) {
          const ctr = this.spawnPoint(500, 720);
          const count = c === 0 ? n - Math.floor(n / clusters) * (clusters - 1) : Math.floor(n / clusters);
          for (let i = 0; i < count && plan.queue.length > 0; i++) {
            const type = plan.queue.pop() as EnemyType;
            const a = randAngle();
            const d = rand(0, 110);
            const x = clamp(ctr.x + Math.cos(a) * d, PAD + 50, ARENA.w - PAD - 50);
            const y = clamp(ctr.y + Math.sin(a) * d, PAD + 50, ARENA.h - PAD - 50);
            this.rifts.push({ x, y, type, t: 0, dur: 0.9, boss: false });
          }
        }
        this.spawnT = plan.interval * rand(0.8, 1.25);
      }
      if (plan.queue.length === 0 && alive === 0) {
        this.waveState = 'cleared';
        this.waveT = 0;
        this.onWaveCleared();
      }
      return;
    }

    if (this.waveT >= 1.6) this.openUpgrade();
  }

  private onWaveCleared(): void {
    const p = this.player;
    const bonus = 100 * this.wave * (this.flawless ? 2 : 1);
    this.score += bonus;
    this.vacuum = true;
    let sub = `+${bonus.toLocaleString()}`;
    if (this.flawless) {
      // Only a flawless wave repairs the player.
      sub = `FLAWLESS  +${bonus.toLocaleString()}`;
      if (p.hp < this.stats.maxHp) {
        p.hp++;
        sub += '  ·  +1 INTEGRITY';
        this.audio.play('heal');
      }
    }
    this.banner = { title: 'WAVE CLEARED', sub, t: 0, dur: 1.5, color: '#bff6ff' };
    this.audio.play('waveClear');
  }

  private openUpgrade(): void {
    const choices = rollUpgrades(this.upgrades, 3);
    if (choices.length === 0) {
      this.startWave(this.wave + 1);
      return;
    }
    this.choices = choices;
    this.setPhase('upgrade');
    this.onChoices?.(choices, { ...this.upgrades });
  }

  // ------------------------------------------------------------------ HUD

  private emitHud(): void {
    const p = this.player;
    const s = this.stats;
    const b = this.boss;
    const h: HudState = {
      hp: p.hp,
      maxHp: s.maxHp,
      charges: p.charges,
      maxCharges: s.maxCharges,
      recharge: p.charges < s.maxCharges ? Math.round((p.rechargeT / s.recharge) * 20) / 20 : 1,
      score: this.score,
      combo: this.combo,
      mult: this.multiplier(),
      comboFrac: this.combo > 0 ? Math.round((this.comboT / COMBO_WINDOW) * 20) / 20 : 0,
      wave: this.wave,
      overdrive: Math.round(this.overdrive * 50) / 50,
      odActive: this.odActive > 0,
      odFrac: this.odActive > 0 ? Math.round((this.odActive / this.odDur) * 50) / 50 : 0,
      shield: p.shield,
      boss: b ? Math.round((b.hp / b.maxHp) * 100) / 100 : null,
      wind: s.wind > 0 ? Math.round(Math.min(1, p.windCount / WIND_K[s.wind - 1]) * 20) / 20 : -1,
    };
    const key = JSON.stringify(h);
    if (key !== this.hudKey) {
      this.hudKey = key;
      this.onHud?.(h);
    }
  }
}
