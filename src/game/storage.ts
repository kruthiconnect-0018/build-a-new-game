const KEY = 'blinkblade.v1';

export interface Save {
  bestScore: number;
  bestWave: number;
  muted: boolean;
  music: boolean;
}

const DEFAULTS: Save = { bestScore: 0, bestWave: 0, muted: false, music: true };

export function loadSave(): Save {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<Save>;
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestWave: Number(parsed.bestWave) || 0,
      muted: !!parsed.muted,
      music: parsed.music !== false,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSave(save: Save): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage can be unavailable (private mode, blocked cookies); scores just won't persist.
  }
}
