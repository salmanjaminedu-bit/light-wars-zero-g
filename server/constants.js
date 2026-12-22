// Single source of truth for Light Wars: Zero-G AR weapons, teams, and match rules.

export const MAX_PLAYERS_PER_ROOM = 12;
export const DEFAULT_SCORE_LIMIT = 20;
export const ALLOWED_SCORE_LIMITS = [10, 20, 30];
export const RESPAWN_TIME_MS = 2600;
export const MATCH_END_DELAY_MS = 9000;
export const MAX_KILL_FEED = 8;
export const ROOM_CODE_LENGTH = 5;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const TEAMS = {
  cyan: {
    id: 'cyan',
    name: 'Cyan',
    primary: '#00f0ff',
    glow: '#009dff',
    core: '#e8ffff',
  },
  magenta: {
    id: 'magenta',
    name: 'Magenta',
    primary: '#ff2bd6',
    glow: '#b81dff',
    core: '#ffe8fb',
  },
};

export const COMBAT = {
  maxHp: 100,
  spawnShield: 25,
  maxShield: 50,
  headshotMult: 1.6,
  killSiphonHp: 20,
  killSiphonShield: 15,
  shieldBoostAmount: 35,
  shieldBoostCooldownMs: 18000,
  spawnInvulnMs: 1500,
  swapCooldownMs: 120,
};

export const WEAPON_ORDER = ['ak47', 'pulse', 'scatter', 'railgun', 'smg'];

export const WEAPONS = {
  ak47: {
    id: 'ak47',
    key: '1',
    name: 'AK-47',
    shortName: 'AK-47',
    damage: 28,
    fireRateMs: 112,
    reloadMs: 1650,
    magSize: 30,
    pellets: 1,
    spreadPx: 14,
    color: '#ffae3d',
    beamWidth: 4.5,
    pierce: false,
    auto: true,
    shake: 5.2,
    description: 'Classic wooden assault rifle (30-round mag)',
  },
  pulse: {
    id: 'pulse',
    key: '2',
    name: 'Pulse Rifle',
    shortName: 'PULSE',
    damage: 22,
    fireRateMs: 155,
    reloadMs: 1050,
    magSize: 24,
    pellets: 1,
    spreadPx: 8,
    color: '#00f0ff',
    beamWidth: 5,
    pierce: false,
    auto: true,
    shake: 3,
    description: 'Balanced laser blaster',
  },
  scatter: {
    id: 'scatter',
    key: '3',
    name: 'Scatter Plasma',
    shortName: 'SCATTER',
    damage: 18,
    fireRateMs: 620,
    reloadMs: 1350,
    magSize: 6,
    pellets: 5,
    spreadPx: 68,
    color: '#ff9d42',
    beamWidth: 4,
    pierce: false,
    auto: false,
    shake: 7,
    description: '5-pellet plasma shotgun',
  },
  railgun: {
    id: 'railgun',
    key: '4',
    name: 'Railgun',
    shortName: 'RAIL',
    damage: 95,
    fireRateMs: 1450,
    reloadMs: 1450,
    magSize: 1,
    pellets: 1,
    spreadPx: 0,
    color: '#ffffff',
    beamWidth: 10,
    pierce: true,
    auto: false,
    shake: 10,
    description: 'Piercing high-damage beam',
  },
  smg: {
    id: 'smg',
    key: '5',
    name: 'Rapid SMG',
    shortName: 'SMG',
    damage: 11,
    fireRateMs: 75,
    reloadMs: 1150,
    magSize: 36,
    pellets: 1,
    spreadPx: 26,
    color: '#a8ff60',
    beamWidth: 3.5,
    pierce: false,
    auto: true,
    shake: 2,
    description: 'Fast fire rate plasma SMG',
  },
};

export function getPublicGameConfig() {
  return {
    mode: 'ar-camera',
    teams: TEAMS,
    combat: COMBAT,
    weaponOrder: WEAPON_ORDER,
    weapons: WEAPONS,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    defaultScoreLimit: DEFAULT_SCORE_LIMIT,
    allowedScoreLimits: ALLOWED_SCORE_LIMITS,
    respawnTimeMs: RESPAWN_TIME_MS,
    matchEndDelayMs: MATCH_END_DELAY_MS,
  };
}
