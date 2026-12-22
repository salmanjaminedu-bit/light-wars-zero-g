// Client-side weapon specs (mirrored for zero-latency Solo AR Practice)
// and Capacitor APK / server URL helpers.

export const SERVER_URL_KEY = 'lw_ar_server_url';
export const NICK_KEY = 'lw_ar_nickname';
export const DEFAULT_SERVER_URL = 'https://light-wars-zero-g.onrender.com';

export const COMBAT = {
  maxHp: 100,
  spawnShield: 25,
  maxShield: 50,
  headshotMult: 1.6,
  killSiphonHp: 20,
  killSiphonShield: 15,
  shieldBoostAmount: 35,
  shieldBoostCooldownMs: 18000,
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
  },
  scatter: {
    id: 'scatter',
    key: '3',
    name: 'Scatter Plasma',
    shortName: 'SCAT',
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
  },
};

export function isCapacitorNative() {
  if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function') {
    return window.Capacitor.isNativePlatform();
  }
  return (
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && window.location.port === '')
  );
}

export function getSavedServerUrl() {
  return (localStorage.getItem(SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
}

export function saveServerUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (cleaned) localStorage.setItem(SERVER_URL_KEY, cleaned);
  else localStorage.removeItem(SERVER_URL_KEY);
  return cleaned;
}

export function getEffectiveServerUrl() {
  const saved = getSavedServerUrl();
  if (saved) return saved;
  if (isCapacitorNative()) return DEFAULT_SERVER_URL;
  return window.location.origin;
}
