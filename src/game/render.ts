import { ARENA, BOMB_R, PAD, S_MOVE, S_RECOVER, S_WINDUP, A_CHARGE } from './constants';
import { ENEMY_DEFS } from './enemies';
import type { Enemy } from './enemies';
import type { Game } from './game';
import { P_DOT, P_RING, P_SHARD, P_SPARK } from './particles';
import { TAU, clamp, poly, rayToBounds } from './util';

const PLAYER_COLOR = '#3df2ff';
const GOLD = '#ffd23d';
const BOSS_WINDUP = 0.95;
const DARTER_WINDUP = 0.6;
const BOMBER_WINDUP = 0.75;

/**
 * Canvas renderer. Everything is drawn with additive blending ("lighter") so overlapping
 * strokes bloom, which gives the neon look without expensive blur passes.
 */
export class Renderer {
  private vig: CanvasGradient | null = null;
  private vigW = 0;
  private vigH = 0;

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  draw(g: Game): void {
    const ctx = this.ctx;
    const s = g.scale;
    const dpr = g.dpr;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#04050b';
    ctx.fillRect(0, 0, g.pw, g.ph);

    // World space, with screen shake.
    const shake = g.trauma * g.trauma * 24 * dpr;
    ctx.setTransform(
      dpr * s,
      0,
      0,
      dpr * s,
      dpr * (g.vw / 2 - g.cam.x * s) + (Math.random() * 2 - 1) * shake,
      dpr * (g.vh / 2 - g.cam.y * s) + (Math.random() * 2 - 1) * shake,
    );
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    this.arena(g);
    this.ground(g);
    if (g.phase !== 'title') {
      this.rifts(g);
      this.telegraphs(g);
      this.shards(g);
      for (const e of g.enemies) if (!e.dead) this.enemy(g, e);
      this.bullets(g);
      this.trails(g);
      this.player(g);
      this.arcs(g);
    }
    this.particles(g);
    this.texts(g);

    // Screen space.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.overlay(g);
  }

  // ------------------------------------------------------------------ world

  private arena(g: Game): void {
    const ctx = this.ctx;
    const s = g.scale;
    const l = g.cam.x - g.vw / (2 * s);
    const r = g.cam.x + g.vw / (2 * s);
    const t = g.cam.y - g.vh / (2 * s);
    const b = g.cam.y + g.vh / (2 * s);
    const G = 80;
    const M = 320;

    ctx.lineWidth = 1 / s;
    ctx.strokeStyle = 'rgba(70,120,220,0.14)';
    ctx.beginPath();
    for (let x = Math.max(0, Math.floor(l / G) * G); x <= Math.min(ARENA.w, r); x += G) {
      if (x % M === 0) continue;
      ctx.moveTo(x, Math.max(0, t));
      ctx.lineTo(x, Math.min(ARENA.h, b));
    }
    for (let y = Math.max(0, Math.floor(t / G) * G); y <= Math.min(ARENA.h, b); y += G) {
      if (y % M === 0) continue;
      ctx.moveTo(Math.max(0, l), y);
      ctx.lineTo(Math.min(ARENA.w, r), y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(90,150,255,0.2)';
    ctx.beginPath();
    for (let x = Math.max(0, Math.floor(l / M) * M); x <= Math.min(ARENA.w, r); x += M) {
      ctx.moveTo(x, Math.max(0, t));
      ctx.lineTo(x, Math.min(ARENA.h, b));
    }
    for (let y = Math.max(0, Math.floor(t / M) * M); y <= Math.min(ARENA.h, b); y += M) {
      ctx.moveTo(Math.max(0, l), y);
      ctx.lineTo(Math.min(ARENA.w, r), y);
    }
    ctx.stroke();

    // Everything outside the arena falls into darkness.
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(2,3,8,0.86)';
    if (l < PAD) ctx.fillRect(l - 2, t - 2, PAD - l + 2, b - t + 4);
    if (r > ARENA.w - PAD) ctx.fillRect(ARENA.w - PAD, t - 2, r - (ARENA.w - PAD) + 2, b - t + 4);
    if (t < PAD) ctx.fillRect(l - 2, t - 2, r - l + 4, PAD - t + 2);
    if (b > ARENA.h - PAD) ctx.fillRect(l - 2, ARENA.h - PAD, r - l + 4, b - (ARENA.h - PAD) + 2);
    ctx.globalCompositeOperation = 'lighter';

    const w = ARENA.w - PAD * 2;
    const h = ARENA.h - PAD * 2;
    const pulse = 0.85 + 0.15 * Math.sin(g.clock * 1.7);
    ctx.strokeStyle = `rgba(70,190,255,${0.14 * pulse})`;
    ctx.lineWidth = 20;
    ctx.strokeRect(PAD, PAD, w, h);
    ctx.strokeStyle = `rgba(90,210,255,${0.35 * pulse})`;
    ctx.lineWidth = 7;
    ctx.strokeRect(PAD, PAD, w, h);
    ctx.strokeStyle = 'rgba(190,245,255,0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD, PAD, w, h);
  }

  /** A pool of light under the player so the floor feels lit. */
  private ground(g: Game): void {
    const ctx = this.ctx;
    const x = g.phase === 'title' ? g.cam.x : g.player.x;
    const y = g.phase === 'title' ? g.cam.y : g.player.y;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 300);
    gr.addColorStop(0, g.odActive > 0 ? 'rgba(255,200,60,0.15)' : 'rgba(40,150,255,0.14)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(x - 300, y - 300, 600, 600);
  }

  private rifts(g: Game): void {
    const ctx = this.ctx;
    for (const r of g.rifts) {
      const k = r.t / r.dur;
      const def = ENEMY_DEFS[r.type];
      const big = r.boss ? 3.4 : r.type === 'brute' ? 1.4 : 1;
      const rad = (72 - 50 * k) * big;
      ctx.strokeStyle = def.color;
      ctx.fillStyle = def.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.2 + 0.6 * k;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, TAU);
      ctx.stroke();
      ctx.save();
      ctx.translate(r.x, r.y);
      poly(ctx, rad * 0.55, 4, r.t * 5 * (r.boss ? -1 : 1));
      ctx.restore();
      ctx.stroke();
      ctx.globalAlpha = 0.5 * k;
      ctx.beginPath();
      ctx.arc(r.x, r.y, (4 + 10 * k) * big, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Attack warnings: the player should always be able to read what is about to happen. */
  private telegraphs(g: Game): void {
    const ctx = this.ctx;
    for (const e of g.enemies) {
      if (e.dead || e.state !== S_WINDUP) continue;
      const def = ENEMY_DEFS[e.type];
      ctx.strokeStyle = def.color;
      ctx.fillStyle = def.color;
      if (e.type === 'darter') {
        const k = 1 - e.stateT / DARTER_WINDUP;
        ctx.globalAlpha = 0.25 + 0.55 * k;
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.dirX * 440, e.y + e.dirY * 440);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (e.type === 'bomber') {
        const k = 1 - e.stateT / BOMBER_WINDUP;
        ctx.globalAlpha = 0.5 + 0.4 * k;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, BOMB_R, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 0.08 + 0.14 * k;
        ctx.beginPath();
        ctx.arc(e.x, e.y, BOMB_R * k, 0, TAU);
        ctx.fill();
      } else if (e.type === 'boss' && e.aux === A_CHARGE) {
        const k = 1 - e.stateT / BOSS_WINDUP;
        const len = rayToBounds(e.x, e.y, e.dirX, e.dirY, 1150 * 0.75, PAD + e.r, PAD + e.r, ARENA.w - PAD - e.r, ARENA.h - PAD - e.r);
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(Math.atan2(e.dirY, e.dirX));
        ctx.globalAlpha = 0.05 + 0.13 * k;
        ctx.fillRect(0, -e.r, len, e.r * 2);
        ctx.globalAlpha = 0.3 + 0.5 * k;
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -e.r, len, e.r * 2);
        ctx.restore();
      } else if (e.type === 'boss') {
        const k = 1 - e.stateT / 0.55;
        ctx.globalAlpha = 0.3 + 0.5 * k;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 30 * (1 - k), 0, TAU);
        ctx.stroke();
      }
    }
    // Pending Afterimage slashes show where they will land.
    for (const b of g.blasts) {
      if (b.kind !== 'echo' || b.delay <= 0) continue;
      const k = 1 - b.delay / b.total;
      ctx.strokeStyle = '#c9a6ff';
      ctx.fillStyle = '#c9a6ff';
      ctx.globalAlpha = 0.2 + 0.5 * k;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.1 * k;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * k, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private shards(g: Game): void {
    const ctx = this.ctx;
    for (const sh of g.shards) {
      if (sh.dead) continue;
      const fade = sh.age > 11 ? 0.35 + 0.65 * Math.abs(Math.sin(sh.age * 12)) : 1;
      ctx.globalAlpha = 0.3 * fade;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(sh.x, sh.y, 8, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = fade;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      poly(ctx, 4.5, 4, sh.age * 5 + sh.x);
      ctx.restore();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private enemy(g: Game, e: Enemy): void {
    const ctx = this.ctx;
    const def = ENEMY_DEFS[e.type];
    const windup = e.state === S_WINDUP;
    let col = e.flash > 0 ? '#ffffff' : def.color;
    if (e.type === 'darter' && windup && Math.sin(g.clock * 50) > 0) col = '#ffffff';
    const r = e.r * (0.45 + 0.55 * Math.min(1, e.age / 0.25));
    const heavy = e.r > 25;

    ctx.save();
    ctx.translate(e.x, e.y);
    switch (e.type) {
      case 'drone':
        poly(ctx, r, 4, e.age * 1.4 + e.seed);
        break;
      case 'darter': {
        const a = e.state === S_MOVE || e.state === S_RECOVER ? Math.atan2(e.vy, e.vx) : Math.atan2(e.dirY, e.dirX);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(r * 1.5, 0);
        ctx.lineTo(-r, r * 0.85);
        ctx.lineTo(-r * 0.4, 0);
        ctx.lineTo(-r, -r * 0.85);
        ctx.closePath();
        break;
      }
      case 'spitter':
        poly(ctx, r, 4, Math.PI / 4 + e.age * 0.9 + e.seed);
        break;
      case 'splitter':
        poly(ctx, r, 5, e.age * 0.7 + e.seed);
        break;
      case 'mite':
        poly(ctx, r, 3, e.age * 6 + e.seed);
        break;
      case 'bomber':
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        break;
      case 'brute':
        poly(ctx, r, 6, e.age * 0.4);
        break;
      case 'boss':
        poly(ctx, r, 8, e.age * 0.3);
        break;
    }
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = col;
    ctx.fill();
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = col;
    ctx.lineWidth = heavy ? 10 : 7;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = heavy ? 3 : 2.2;
    ctx.stroke();

    for (let i = 0; i < e.armor; i++) {
      // One white ring per armor layer: each takes an extra cut.
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + 6 + i * 4, 0, TAU);
      ctx.stroke();
    }

    // Inner detail, which doubles as state feedback.
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.6;
    switch (e.type) {
      case 'drone':
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, TAU);
        ctx.fill();
        break;
      case 'spitter': {
        const k = windup ? 1 - e.stateT / 0.45 : 0;
        ctx.globalAlpha = 0.5 + 0.5 * k;
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.25 + 0.4 * k), 0, TAU);
        ctx.fill();
        break;
      }
      case 'splitter':
        ctx.globalAlpha = 0.85;
        for (let i = 0; i < 3; i++) {
          const a = e.age * 1.2 + (i * TAU) / 3;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, 2.6, 0, TAU);
          ctx.fill();
        }
        break;
      case 'bomber': {
        const pulse = 0.5 + 0.5 * Math.sin(g.clock * (windup ? 40 : 7));
        ctx.globalAlpha = 0.35 + 0.6 * pulse;
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.3 + 0.25 * pulse), 0, TAU);
        ctx.fill();
        break;
      }
      case 'brute':
        // The inner hexagon shrinks with remaining health.
        ctx.globalAlpha = 0.9;
        poly(ctx, r * (0.3 + 0.45 * (e.hp / e.maxHp)), 6, -e.age * 0.8);
        ctx.stroke();
        break;
      case 'boss': {
        ctx.globalAlpha = 0.9;
        poly(ctx, r * 0.62, 4, -e.age * 0.7);
        ctx.stroke();
        const pulse = 0.5 + 0.5 * Math.sin(g.clock * 5);
        ctx.globalAlpha = 0.4 + 0.5 * pulse;
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.2 + 0.08 * pulse), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, r + 14, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(e.hp / e.maxHp, 0, 1));
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private bullets(g: Game): void {
    const ctx = this.ctx;
    for (const b of g.bullets) {
      if (b.dead) continue;
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = b.friendly ? PLAYER_COLOR : '#ff4d5e';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 2.2, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = b.friendly ? '#e8ffff' : '#ffe1e1';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.75, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private kite(ctx: CanvasRenderingContext2D): void {
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(-12, 11);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-12, -11);
    ctx.closePath();
  }

  private trails(g: Game): void {
    const ctx = this.ctx;
    for (const gh of g.fx.ghosts) {
      const k = gh.life / gh.max;
      ctx.save();
      ctx.translate(gh.x, gh.y);
      ctx.rotate(gh.angle);
      this.kite(ctx);
      ctx.restore();
      ctx.globalAlpha = k * 0.5;
      ctx.strokeStyle = PLAYER_COLOR;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const sl of g.fx.slashes) {
      const k = sl.life / sl.max;
      const dx = sl.x2 - sl.x1;
      const dy = sl.y2 - sl.y1;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const w = sl.width * (0.3 + 0.7 * k);
      // A spike from the blink origin to a diamond head where it ended.
      ctx.beginPath();
      ctx.moveTo(sl.x1, sl.y1);
      ctx.lineTo(sl.x2 - uy * w, sl.y2 + ux * w);
      ctx.lineTo(sl.x2 + ux * w * 1.6, sl.y2 + uy * w * 1.6);
      ctx.lineTo(sl.x2 + uy * w, sl.y2 - ux * w);
      ctx.closePath();
      ctx.globalAlpha = k * 0.5;
      ctx.fillStyle = sl.color;
      ctx.fill();
      ctx.globalAlpha = k;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sl.x1, sl.y1);
      ctx.lineTo(sl.x2, sl.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private player(g: Game): void {
    const p = g.player;
    if (p.dead) return;
    const ctx = this.ctx;
    const od = g.odActive > 0;
    const col = od ? GOLD : PLAYER_COLOR;

    // Blink charges orbit the player so they can be read without looking away.
    const n = g.stats.maxCharges;
    const R = 28;
    const span = (TAU / n) * 0.62;
    ctx.strokeStyle = col;
    for (let i = 0; i < n; i++) {
      const a0 = g.clock * 1.6 + (i * TAU) / n;
      const full = od || i < p.charges;
      const charging = !od && i === p.charges;
      ctx.globalAlpha = full ? 0.95 : charging ? 0.4 : 0.14;
      ctx.lineWidth = full ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R, a0, a0 + (charging ? span * (p.rechargeT / g.stats.recharge) : span));
      ctx.stroke();
    }

    if (p.shield) {
      ctx.globalAlpha = 0.5 + 0.2 * Math.sin(g.clock * 6);
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 21, 0, TAU);
      ctx.stroke();
    }

    // A short aim tick in front of the player.
    if (!p.dash) {
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x + p.aimX * 36, p.y + p.aimY * 36);
      ctx.lineTo(p.x + p.aimX * 62, p.y + p.aimY * 62);
      ctx.stroke();
    }

    const flick = p.invuln > 0 && !p.dash ? (Math.sin(g.clock * 45) > 0 ? 0.3 : 0.95) : 1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.aimAngle);
    this.kite(ctx);
    ctx.globalAlpha = 0.22 * flick;
    ctx.fillStyle = col;
    ctx.fill();
    ctx.globalAlpha = 0.35 * flick;
    ctx.strokeStyle = col;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.globalAlpha = flick;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = p.hurtT > 0 ? '#ff6b81' : '#ffffff';
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private arcs(g: Game): void {
    const ctx = this.ctx;
    for (const a of g.fx.arcs) {
      const k = a.life / a.max;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      for (let i = 0; i < a.pts.length; i += 2) ctx.lineTo(a.pts[i], a.pts[i + 1]);
      ctx.lineTo(a.x2, a.y2);
      ctx.globalAlpha = k * 0.3;
      ctx.strokeStyle = '#7fe9ff';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.globalAlpha = k;
      ctx.strokeStyle = '#eaffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private particles(g: Game): void {
    const ctx = this.ctx;
    for (const p of g.fx.parts) {
      const k = p.life / p.max;
      switch (p.kind) {
        case P_SPARK:
          ctx.globalAlpha = k;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
          ctx.stroke();
          break;
        case P_SHARD: {
          const c = Math.cos(p.rot) * p.size;
          const sn = Math.sin(p.rot) * p.size;
          ctx.globalAlpha = k;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.x - c, p.y - sn);
          ctx.lineTo(p.x + c, p.y + sn);
          ctx.stroke();
          break;
        }
        case P_RING: {
          const r = p.size + (p.r1 - p.size) * (1 - k * k);
          ctx.globalAlpha = k * 0.9;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1 + 3 * k;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.stroke();
          break;
        }
        case P_DOT:
          ctx.globalAlpha = Math.min(1, k * 1.5);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.size * Math.min(1, k * 2.5)), 0, TAU);
          ctx.fill();
          break;
      }
    }
    ctx.globalAlpha = 1;
  }

  private texts(g: Game): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of g.fx.texts) {
      const k = t.life / t.max;
      const pop = Math.min(1, (1 - k) * 8);
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.font = `800 ${Math.round(t.size * (0.6 + 0.4 * pop))}px Orbitron, ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ screen space

  private overlay(g: Game): void {
    const ctx = this.ctx;
    const w = g.vw;
    const h = g.vh;
    const diag = Math.hypot(w, h) * 0.62;

    if (!this.vig || this.vigW !== w || this.vigH !== h) {
      const gr = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, diag);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(0,0,0,0.62)');
      this.vig = gr;
      this.vigW = w;
      this.vigH = h;
    }
    ctx.fillStyle = this.vig;
    ctx.fillRect(0, 0, w, h);

    const edge = (rgb: string, alpha: number): void => {
      const gr = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, diag);
      gr.addColorStop(0, `rgba(${rgb},0)`);
      gr.addColorStop(1, `rgba(${rgb},${alpha})`);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    };

    if (g.odActive > 0) edge('255,170,30', 0.16 + 0.05 * Math.sin(g.clock * 10));
    if (g.flash > 0) {
      if (g.flashKind === 1) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,255,255,${g.flash * 0.6})`;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
      } else {
        edge('255,30,60', 0.6 * g.flash);
      }
    }
    if (g.phase === 'playing' && !g.player.dead && g.player.hp === 1) {
      edge('255,30,60', 0.16 + 0.1 * Math.sin(g.clock * 6));
    }

    ctx.globalCompositeOperation = 'lighter';

    const b = g.banner;
    if (b && g.phase === 'playing') {
      const a = Math.min(1, b.t / 0.25) * Math.min(1, (b.dur - b.t) / 0.45);
      const size = Math.round(clamp(w * 0.055, 26, 64));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = `900 ${size}px Orbitron, ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = b.color;
      ctx.fillText(b.title, w / 2, h * 0.3);
      if (b.sub) {
        ctx.globalAlpha = Math.max(0, a) * 0.85;
        ctx.font = `600 ${Math.round(clamp(size * 0.36, 11, 22))}px "Chakra Petch", ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = '#e6f4ff';
        ctx.fillText(b.sub, w / 2, h * 0.3 + size * 0.95);
      }
      ctx.globalAlpha = 1;
    }

    if (g.phase === 'playing') {
      const inp = g.input;
      if (inp.joy.id !== -1) {
        let dx = inp.joy.x - inp.joy.ox;
        let dy = inp.joy.y - inp.joy.oy;
        const d = Math.hypot(dx, dy);
        if (d > 56) {
          dx *= 56 / d;
          dy *= 56 / d;
        }
        ctx.strokeStyle = 'rgba(160,230,255,0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(inp.joy.ox, inp.joy.oy, 56, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(61,242,255,0.35)';
        ctx.beginPath();
        ctx.arc(inp.joy.ox + dx, inp.joy.oy + dy, 22, 0, TAU);
        ctx.fill();
      }
      if (inp.aim.id !== -1) {
        const dx = inp.aim.x - inp.aim.ox;
        const dy = inp.aim.y - inp.aim.oy;
        const d = Math.hypot(dx, dy);
        ctx.strokeStyle = 'rgba(255,210,61,0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(inp.aim.ox, inp.aim.oy);
        ctx.lineTo(inp.aim.x, inp.aim.y);
        if (d > 22) {
          // Arrowhead: this is the direction the blink will go.
          const ux = dx / d;
          const uy = dy / d;
          ctx.moveTo(inp.aim.x - ux * 14 - uy * 9, inp.aim.y - uy * 14 + ux * 9);
          ctx.lineTo(inp.aim.x, inp.aim.y);
          ctx.lineTo(inp.aim.x - ux * 14 + uy * 9, inp.aim.y - uy * 14 - ux * 9);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(inp.aim.ox, inp.aim.oy, 14, 0, TAU);
        ctx.stroke();
      }
      if (inp.mouseFresh()) {
        const x = inp.mouseX;
        const y = inp.mouseY;
        ctx.strokeStyle = 'rgba(200,250,255,0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        for (let i = 0; i < 4; i++) {
          const a = (i * TAU) / 4;
          ctx.moveTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13);
          ctx.lineTo(x + Math.cos(a) * 19, y + Math.sin(a) * 19);
        }
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}
