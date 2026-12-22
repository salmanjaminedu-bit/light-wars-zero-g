// Firebase Firestore persistence layer using firebase-admin.
// Reads credentials from environment variables (never committed to git!).
// Gracefully falls back to in-memory storage if credentials are not configured.

const MAX_MEMORY_MATCHES = 30;

function toPlayerKey(nickname) {
  return String(nickname || 'pilot')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 24) || 'pilot';
}

function parseCredentials() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson && rawJson.trim()) {
    try {
      return JSON.parse(rawJson);
    } catch (err) {
      console.error('[Firestore] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

export class FirestoreStore {
  constructor() {
    this.db = null;
    this.FieldValue = null;
    this.enabled = false;
    this.mode = 'memory';

    // In-memory fallback stores for instant zero-config local testing
    this.memPlayers = new Map();
    this.memMatches = [];
  }

  async init() {
    const creds = parseCredentials();
    const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!creds && !gac) {
      console.log('[Firestore] No credentials found (FIREBASE_SERVICE_ACCOUNT_JSON). Running in memory fallback mode.');
      return false;
    }

    try {
      const adminMod = await import('firebase-admin');
      const admin = adminMod.default || adminMod;

      if (!admin.apps || admin.apps.length === 0) {
        if (creds) {
          admin.initializeApp({
            credential: admin.credential.cert(creds),
            projectId: creds.project_id,
          });
        } else {
          admin.initializeApp({
            credential: admin.credential.applicationDefault(),
          });
        }
      }

      this.db = admin.firestore();
      this.FieldValue = admin.firestore.FieldValue;
      this.enabled = true;
      this.mode = 'firestore';
      console.log('[Firestore] Connected to Firebase Firestore successfully.');
      return true;
    } catch (err) {
      console.error('[Firestore] Initialization failed; falling back to memory:', err.message);
      this.enabled = false;
      this.mode = 'memory';
      return false;
    }
  }

  getStatus() {
    return {
      enabled: this.enabled,
      mode: this.mode,
    };
  }

  async upsertRoom(roomData) {
    if (!this.enabled) return;
    try {
      await this.db.collection('rooms').doc(roomData.code).set(
        {
          code: roomData.code,
          hostName: roomData.hostName || 'Host',
          scoreLimit: roomData.scoreLimit,
          status: roomData.status,
          teamScores: roomData.teamScores,
          playerCount: roomData.playerCount,
          mode: 'ar-camera',
          updatedAt: this.FieldValue.serverTimestamp(),
          ...(roomData.created ? { createdAt: this.FieldValue.serverTimestamp() } : {}),
        },
        { merge: true }
      );
    } catch (err) {
      console.error('[Firestore] upsertRoom error:', err.message);
    }
  }

  async recordKill(roomCode, entry) {
    if (!this.enabled) return;
    try {
      await this.db
        .collection('rooms')
        .doc(roomCode)
        .collection('killFeed')
        .add({
          killerName: entry.killerName,
          killerTeam: entry.killerTeam,
          victimName: entry.victimName,
          victimTeam: entry.victimTeam,
          weapon: entry.weapon,
          hitZone: entry.hitZone || 'body',
          createdAt: this.FieldValue.serverTimestamp(),
        });
    } catch (err) {
      console.error('[Firestore] recordKill error:', err.message);
    }
  }

  async recordMatchEnd(summary) {
    // Always update in-memory cache so UI stays responsive even without Firestore.
    const endedAtIso = new Date().toISOString();
    const record = {
      ...summary,
      endedAt: endedAtIso,
    };
    this.memMatches.unshift(record);
    if (this.memMatches.length > MAX_MEMORY_MATCHES) {
      this.memMatches.length = MAX_MEMORY_MATCHES;
    }

    for (const p of summary.scoreboard || []) {
      if (p.isBot) continue;
      const key = toPlayerKey(p.nickname);
      const won = p.team === summary.winner ? 1 : 0;
      const existing = this.memPlayers.get(key) || {
        playerKey: key,
        nickname: p.nickname,
        totalKills: 0,
        totalDeaths: 0,
        headshots: 0,
        totalDamage: 0,
        wins: 0,
        matchesPlayed: 0,
      };
      existing.nickname = p.nickname;
      existing.totalKills += p.kills || 0;
      existing.totalDeaths += p.deaths || 0;
      existing.headshots += p.headshots || 0;
      existing.totalDamage += p.damageDealt || 0;
      existing.wins += won;
      existing.matchesPlayed += 1;
      existing.lastSeenAt = endedAtIso;
      this.memPlayers.set(key, existing);
    }

    if (!this.enabled) return;

    try {
      const batch = this.db.batch();
      const matchRef = this.db.collection('matches').doc();
      batch.set(matchRef, {
        roomCode: summary.roomCode,
        winner: summary.winner,
        teamScores: summary.teamScores,
        scoreLimit: summary.scoreLimit,
        durationSec: summary.durationSec,
        mvp: summary.mvp || null,
        scoreboard: summary.scoreboard || [],
        mode: 'ar-camera',
        endedAt: this.FieldValue.serverTimestamp(),
      });

      const roomRef = this.db.collection('rooms').doc(summary.roomCode);
      batch.set(
        roomRef,
        {
          status: 'ended',
          teamScores: summary.teamScores,
          winner: summary.winner,
          updatedAt: this.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      for (const p of summary.scoreboard || []) {
        if (p.isBot) continue;
        const key = toPlayerKey(p.nickname);
        const won = p.team === summary.winner ? 1 : 0;
        const playerRef = this.db.collection('players').doc(key);
        batch.set(
          playerRef,
          {
            playerKey: key,
            nickname: p.nickname,
            totalKills: this.FieldValue.increment(p.kills || 0),
            totalDeaths: this.FieldValue.increment(p.deaths || 0),
            headshots: this.FieldValue.increment(p.headshots || 0),
            totalDamage: this.FieldValue.increment(Math.round(p.damageDealt || 0)),
            wins: this.FieldValue.increment(won),
            matchesPlayed: this.FieldValue.increment(1),
            lastSeenAt: this.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      await batch.commit();
    } catch (err) {
      console.error('[Firestore] recordMatchEnd error:', err.message);
    }
  }

  async getLeaderboard(limit = 20) {
    if (this.enabled) {
      try {
        const snap = await this.db
          .collection('players')
          .orderBy('totalKills', 'desc')
          .limit(limit)
          .get();
        return snap.docs.map((doc) => {
          const d = doc.data();
          return {
            nickname: d.nickname || doc.id,
            totalKills: d.totalKills || 0,
            totalDeaths: d.totalDeaths || 0,
            headshots: d.headshots || 0,
            totalDamage: d.totalDamage || 0,
            wins: d.wins || 0,
            matchesPlayed: d.matchesPlayed || 0,
          };
        });
      } catch (err) {
        console.error('[Firestore] getLeaderboard error:', err.message);
      }
    }

    return Array.from(this.memPlayers.values())
      .sort((a, b) => b.totalKills - a.totalKills || b.wins - a.wins)
      .slice(0, limit);
  }

  async getRecentMatches(limit = 15) {
    if (this.enabled) {
      try {
        const snap = await this.db
          .collection('matches')
          .orderBy('endedAt', 'desc')
          .limit(limit)
          .get();
        return snap.docs.map((doc) => {
          const d = doc.data();
          const endedAt = d.endedAt?.toDate ? d.endedAt.toDate().toISOString() : d.endedAt;
          return {
            id: doc.id,
            roomCode: d.roomCode,
            winner: d.winner,
            teamScores: d.teamScores,
            durationSec: d.durationSec || 0,
            mvp: d.mvp || null,
            playerCount: Array.isArray(d.scoreboard) ? d.scoreboard.length : 0,
            endedAt,
          };
        });
      } catch (err) {
        console.error('[Firestore] getRecentMatches error:', err.message);
      }
    }

    return this.memMatches.slice(0, limit).map((m, idx) => ({
      id: `mem-${idx}`,
      roomCode: m.roomCode,
      winner: m.winner,
      teamScores: m.teamScores,
      durationSec: m.durationSec || 0,
      mvp: m.mvp || null,
      playerCount: Array.isArray(m.scoreboard) ? m.scoreboard.length : 0,
      endedAt: m.endedAt,
    }));
  }
}
