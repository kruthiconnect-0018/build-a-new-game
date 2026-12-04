export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const rand = (a: number, b: number): number => a + Math.random() * (b - a);
export const randAngle = (): number => Math.random() * TAU;
export const randInt = (a: number, b: number): number => Math.floor(rand(a, b + 1));

/** Frame-rate independent exponential smoothing. */
export const damp = (a: number, b: number, lambda: number, dt: number): number => a + (b - a) * (1 - Math.exp(-lambda * dt));

/** Shortest-path angle interpolation. */
export function angleLerp(a: number, b: number, t: number): number {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * t;
}

/** Distance from point P to segment AB. */
export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const l2 = abx * abx + aby * aby;
  const t = l2 > 0 ? clamp(((px - ax) * abx + (py - ay) * aby) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/** How far a ray can travel from (x,y) along (dx,dy) before leaving the given box. */
export function rayToBounds(
  x: number,
  y: number,
  dx: number,
  dy: number,
  dist: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): number {
  let t = dist;
  if (dx > 0) t = Math.min(t, (maxX - x) / dx);
  else if (dx < 0) t = Math.min(t, (minX - x) / dx);
  if (dy > 0) t = Math.min(t, (maxY - y) / dy);
  else if (dy < 0) t = Math.min(t, (minY - y) / dy);
  return Math.max(0, t);
}

/** Regular polygon path centred on the current origin. */
export function poly(ctx: CanvasRenderingContext2D, r: number, sides: number, rot = 0): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * TAU) / sides;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Clamp a camera centre so the view stays near the arena, or centre it when the view is larger. */
export function clampView(v: number, half: number, size: number, slack: number): number {
  return half * 2 >= size + slack * 2 ? size / 2 : clamp(v, half - slack, size - half + slack);
}
