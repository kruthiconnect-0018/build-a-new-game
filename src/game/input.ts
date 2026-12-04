// Keyboard, mouse and touch input.
//
//   Move:  WASD / arrow keys, or the left half of a touch screen (virtual stick).
//   Blink: left click (toward the cursor), Space / Shift / right click (movement direction),
//          or swipe on the right half of a touch screen. A quick tap auto-aims at the nearest enemy.

export interface BlinkRequest {
  kind: 'mouse' | 'dir' | 'auto';
  dx: number;
  dy: number;
}

const JOY_R = 56;
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  readonly keys = new Set<string>();
  moveX = 0;
  moveY = 0;
  mouseX = 0;
  mouseY = 0;
  isTouch = false;

  /** Virtual stick (touch). id is -1 when inactive. */
  readonly joy = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  /** Blink aim drag (touch). id is -1 when inactive. */
  readonly aim = { id: -1, ox: 0, oy: 0, x: 0, y: 0, t0: 0 };

  onPause: (() => void) | null = null;
  onKey: ((code: string) => void) | null = null;
  onTouchMode: (() => void) | null = null;

  private mouseAt = -1e9;
  private lastTouchAt = -1e9;
  private queue: BlinkRequest[] = [];

  attach(el: HTMLElement): () => void {
    const w = window;
    w.addEventListener('keydown', this.onKeyDown);
    w.addEventListener('keyup', this.onKeyUp);
    w.addEventListener('blur', this.onBlur);
    w.addEventListener('mousemove', this.onMouseMove);
    el.addEventListener('mousedown', this.onMouseDown);
    el.addEventListener('contextmenu', this.onContext);
    el.addEventListener('touchstart', this.onTouchStart, { passive: false });
    el.addEventListener('touchmove', this.onTouchMove, { passive: false });
    el.addEventListener('touchend', this.onTouchEnd, { passive: false });
    el.addEventListener('touchcancel', this.onTouchEnd, { passive: false });
    return () => {
      w.removeEventListener('keydown', this.onKeyDown);
      w.removeEventListener('keyup', this.onKeyUp);
      w.removeEventListener('blur', this.onBlur);
      w.removeEventListener('mousemove', this.onMouseMove);
      el.removeEventListener('mousedown', this.onMouseDown);
      el.removeEventListener('contextmenu', this.onContext);
      el.removeEventListener('touchstart', this.onTouchStart);
      el.removeEventListener('touchmove', this.onTouchMove);
      el.removeEventListener('touchend', this.onTouchEnd);
      el.removeEventListener('touchcancel', this.onTouchEnd);
    };
  }

  /** True while the mouse is the active aiming device. */
  mouseFresh(): boolean {
    return !this.isTouch && performance.now() - this.mouseAt < 2500;
  }

  request(req: BlinkRequest): void {
    if (this.queue.length < 4) this.queue.push(req);
  }

  takeBlinks(): BlinkRequest[] {
    if (this.queue.length === 0) return [];
    const q = this.queue;
    this.queue = [];
    return q;
  }

  clearBlinks(): void {
    this.queue.length = 0;
  }

  update(): void {
    let x = 0;
    let y = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    if (this.joy.id !== -1) {
      x += (this.joy.x - this.joy.ox) / JOY_R;
      y += (this.joy.y - this.joy.oy) / JOY_R;
    }
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    this.moveX = x;
    this.moveY = y;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const c = e.code;
    if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    // Keep Space / Enter from re-activating a button that still has focus.
    if (c === 'Space' || c === 'Enter') (document.activeElement as HTMLElement | null)?.blur?.();
    if (MOVE_KEYS.has(c)) this.keys.add(c);
    if (c === 'Space' || c === 'ShiftLeft' || c === 'ShiftRight') this.request({ kind: 'dir', dx: 0, dy: 0 });
    else if (c === 'Escape' || c === 'KeyP') this.onPause?.();
    this.onKey?.(c);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.joy.id = -1;
    this.aim.id = -1;
    this.onPause?.();
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.mouseAt = performance.now();
  };

  private onMouseDown = (e: MouseEvent): void => {
    // Ignore the synthetic mouse events some browsers emit after a touch.
    if (performance.now() - this.lastTouchAt < 700) return;
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.mouseAt = performance.now();
    if (e.button === 0) this.request({ kind: 'mouse', dx: 0, dy: 0 });
    else if (e.button === 2) this.request({ kind: 'dir', dx: 0, dy: 0 });
  };

  private onContext = (e: Event): void => {
    e.preventDefault();
  };

  private onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    this.lastTouchAt = performance.now();
    if (!this.isTouch) {
      this.isTouch = true;
      this.onTouchMode?.();
    }
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      // A finger that is already steering or aiming keeps its job, even if the browser reports it again.
      if (t.identifier === this.joy.id || t.identifier === this.aim.id) continue;
      if (t.clientX < window.innerWidth * 0.5 && this.joy.id === -1) {
        this.joy.id = t.identifier;
        this.joy.ox = this.joy.x = t.clientX;
        this.joy.oy = this.joy.y = t.clientY;
      } else if (this.aim.id === -1) {
        this.aim.id = t.identifier;
        this.aim.ox = this.aim.x = t.clientX;
        this.aim.oy = this.aim.y = t.clientY;
        this.aim.t0 = performance.now();
      }
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joy.id) {
        this.joy.x = t.clientX;
        this.joy.y = t.clientY;
      } else if (t.identifier === this.aim.id) {
        this.aim.x = t.clientX;
        this.aim.y = t.clientY;
      }
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    this.lastTouchAt = performance.now();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.joy.id) {
        this.joy.id = -1;
      } else if (t.identifier === this.aim.id) {
        const dx = this.aim.x - this.aim.ox;
        const dy = this.aim.y - this.aim.oy;
        const d = Math.hypot(dx, dy);
        if (d > 22) this.request({ kind: 'dir', dx: dx / d, dy: dy / d });
        else if (performance.now() - this.aim.t0 < 350) this.request({ kind: 'auto', dx: 0, dy: 0 });
        this.aim.id = -1;
      }
    }
  };
}
