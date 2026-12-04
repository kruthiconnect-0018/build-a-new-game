import { rand, randAngle, TAU } from './util';

export const P_SPARK = 0;
export const P_SHARD = 1;
export const P_RING = 2;
export const P_DOT = 3;

export interface Particle {
  kind: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  drag: number;
  rot: number;
  vr: number;
  /** End radius for rings. */
  r1: number;
}

export interface Slash {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  max: number;
  width: number;
  color: string;
}

export interface Ghost {
  x: number;
  y: number;
  angle: number;
  life: number;
  max: number;
}

export interface Arc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  max: number;
  pts: number[];
}

export interface FloatText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
}

const MAX_PARTS = 1500;

/** Purely cosmetic effects: particles, slash trails, lightning and floating text. */
export class Effects {
  parts: Particle[] = [];
  slashes: Slash[] = [];
  ghosts: Ghost[] = [];
  arcs: Arc[] = [];
  texts: FloatText[] = [];

  clear(): void {
    this.parts.length = 0;
    this.slashes.length = 0;
    this.ghosts.length = 0;
    this.arcs.length = 0;
    this.texts.length = 0;
  }

  private add(p: Particle): void {
    if (this.parts.length > MAX_PARTS) this.parts.splice(0, 200);
    this.parts.push(p);
  }

  sparks(x: number, y: number, n: number, color: string, speed = 320, dx = 0, dy = 0, spread = TAU): void {
    const directed = dx !== 0 || dy !== 0;
    const base = Math.atan2(dy, dx);
    for (let i = 0; i < n; i++) {
      const a = directed ? base + rand(-spread / 2, spread / 2) : randAngle();
      const sp = speed * rand(0.35, 1);
      const life = rand(0.18, 0.45);
      this.add({
        kind: P_SPARK,
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        max: life,
        size: rand(1.5, 3),
        color,
        drag: 3,
        rot: 0,
        vr: 0,
        r1: 0,
      });
    }
  }

  ring(x: number, y: number, r0: number, r1: number, color: string, life = 0.35): void {
    this.add({ kind: P_RING, x, y, vx: 0, vy: 0, life, max: life, size: r0, color, drag: 0, rot: 0, vr: 0, r1 });
  }

  dots(x: number, y: number, n: number, color: string, speed: number, life = 0.8): void {
    for (let i = 0; i < n; i++) {
      const a = randAngle();
      const sp = speed * rand(0.3, 1);
      const l = life * rand(0.6, 1);
      this.add({
        kind: P_DOT,
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: l,
        max: l,
        size: rand(2, 5),
        color,
        drag: 2,
        rot: 0,
        vr: 0,
        r1: 0,
      });
    }
  }

  /** Enemy death: debris lines, sparks and two rings, thrown along the killing direction. */
  burst(x: number, y: number, color: string, dx: number, dy: number, r: number, n = 9): void {
    for (let i = 0; i < n; i++) {
      const a = randAngle();
      const sp = rand(120, 420);
      const life = rand(0.35, 0.75);
      this.add({
        kind: P_SHARD,
        x,
        y,
        vx: Math.cos(a) * sp + dx * 220,
        vy: Math.sin(a) * sp + dy * 220,
        life,
        max: life,
        size: rand(4, 9) * (r > 25 ? 1.6 : 1),
        color,
        drag: 3.5,
        rot: randAngle(),
        vr: rand(-14, 14),
        r1: 0,
      });
    }
    this.sparks(x, y, Math.round(n * 0.9), color, 620, dx, dy, 2.4);
    if (dx !== 0 || dy !== 0) {
      // A bright "cut" line through the enemy.
      this.add({
        kind: P_SHARD,
        x,
        y,
        vx: dx * 70,
        vy: dy * 70,
        life: 0.22,
        max: 0.22,
        size: r * 2.8,
        color: '#ffffff',
        drag: 1,
        rot: Math.atan2(dy, dx),
        vr: 0,
        r1: 0,
      });
    }
    this.ring(x, y, r * 0.5, r * 2.8, color, 0.32);
    this.ring(x, y, 0, r * 1.7, '#ffffff', 0.18);
  }

  text(x: number, y: number, text: string, color: string, size = 16, life = 0.9): void {
    if (this.texts.length > 40) this.texts.shift();
    this.texts.push({ x, y, vy: -70, text, color, size, life, max: life });
  }

  slash(x1: number, y1: number, x2: number, y2: number, color: string, width = 16): void {
    this.slashes.push({ x1, y1, x2, y2, life: 0.32, max: 0.32, width, color });
  }

  ghost(x: number, y: number, angle: number): void {
    this.ghosts.push({ x, y, angle, life: 0.26, max: 0.26 });
  }

  arc(x1: number, y1: number, x2: number, y2: number): void {
    const pts: number[] = [];
    const n = 6;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const off = rand(-24, 24);
      pts.push(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
    }
    this.arcs.push({ x1, y1, x2, y2, life: 0.16, max: 0.16, pts });
  }

  update(dt: number): void {
    const ps = this.parts;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.drag > 0) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.rot += p.vr * dt;
      ps[w++] = p;
    }
    ps.length = w;

    compact(this.slashes, dt);
    compact(this.ghosts, dt);
    compact(this.arcs, dt);

    const ts = this.texts;
    w = 0;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      t.life -= dt;
      if (t.life <= 0) continue;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-2.5 * dt);
      ts[w++] = t;
    }
    ts.length = w;
  }
}

function compact<T extends { life: number }>(arr: T[], dt: number): void {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const it = arr[i];
    it.life -= dt;
    if (it.life > 0) arr[w++] = it;
  }
  arr.length = w;
}
