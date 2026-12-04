// Shared tuning constants for BLINKBLADE.

export const ARENA = { w: 2400, h: 1600, pad: 36 };
export const PAD = ARENA.pad;

export const PLAYER_R = 14;
export const BLINK_DUR = 0.11;
export const COMBO_WINDOW = 2.8;

/** Overdrive gained per collected shard. */
export const SHARD_OD = 0.032;

/** Explosion radius of bombers. */
export const BOMB_R = 165;

// Per-level tables for upgrades.
export const SHOCK_R = [72, 96, 122];
export const ECHO_R = [90, 115, 140];
export const WIND_K = [30, 22, 15];
export const AEGIS_T = [20, 14, 9];
export const FOCUS_T = [1.5, 2.1, 2.8];

// Enemy state machine.
export const S_MOVE = 0;
export const S_WINDUP = 1;
export const S_ACT = 2;
export const S_RECOVER = 3;

// Boss attack ids.
export const A_BURST = 0;
export const A_CHARGE = 1;
export const A_SUMMON = 2;
export const A_SPIRAL = 3;
