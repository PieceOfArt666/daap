import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { MongoClient } from 'mongodb';
import { cert, getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = Number(process.env.PORT || 3001);
const host = String(process.env.HOST || '0.0.0.0');
const allowedOrigins = String(process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
const databaseState = { client: null, db: null, error: null };
let firebaseAuth = null;
const monitorPagePath = path.resolve(__dirname, '../public/monitor.html');
const metrics = { startedAt: Date.now(), requests: 0, completed: 0, errors: 0, totalLatencyMs: 0, recent: [] };
let cpuSample = { at: process.hrtime.bigint(), usage: process.cpuUsage() };

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin is not allowed by ALLOWED_ORIGINS.'));
} }));
app.use(express.json({ limit: '64kb' }));
app.use((req, res, next) => {
  const startedAt = Date.now();
  metrics.requests += 1;
  res.on('finish', () => {
    const latencyMs = Date.now() - startedAt;
    metrics.completed += 1;
    metrics.totalLatencyMs += latencyMs;
    if (res.statusCode >= 500) metrics.errors += 1;
    metrics.recent.unshift({ method: req.method, path: req.path, status: res.statusCode, latencyMs, at: new Date().toISOString() });
    if (metrics.recent.length > 80) metrics.recent.length = 80;
  });
  next();
});

function initFirebase() {
  if (firebaseAuth) return firebaseAuth;
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const hasCredentials = raw && raw !== '{}';
  const hasApplicationDefault = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  if (!hasCredentials && !hasApplicationDefault) return null;
  try {
    const options = hasCredentials
      ? { credential: cert(JSON.parse(raw)), projectId: process.env.FIREBASE_PROJECT_ID }
      : { projectId: process.env.FIREBASE_PROJECT_ID };
    const firebaseApp = getApps().length ? getApp() : initializeApp(options);
    firebaseAuth = getFirebaseAuth(firebaseApp);
    return firebaseAuth;
  } catch (error) {
    console.error('Firebase setup failed:', error.message);
    return null;
  }
}

async function ensureIndexes(db) {
  await Promise.all([
    db.collection('profiles').createIndex({ uid: 1 }, { unique: true }),
    db.collection('dropParticipants').createIndex({ dropId: 1, uid: 1 }, { unique: true }),
    db.collection('dropParticipants').createIndex({ dropId: 1, consentAt: 1 }),
    db.collection('matches').createIndex({ dropId: 1, participantA: 1, participantB: 1 }, { unique: true }),
    db.collection('messages').createIndex({ matchId: 1, createdAt: 1 }),
    db.collection('blocks').createIndex({ actorUid: 1, targetUid: 1 }, { unique: true }),
    db.collection('reports').createIndex({ createdAt: -1 })
  ]);
}

async function getDatabase() {
  if (databaseState.db) return databaseState.db;
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) return null;
  try {
    databaseState.client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, family: 4 });
    await databaseState.client.connect();
    databaseState.db = databaseState.client.db(process.env.MONGODB_DB || 'lockom');
    await ensureIndexes(databaseState.db);
    databaseState.error = null;
    return databaseState.db;
  } catch (error) {
    databaseState.error = error;
    if (databaseState.client) await databaseState.client.close().catch(() => {});
    databaseState.client = null;
    databaseState.db = null;
    return null;
  }
}

async function requireDatabase(req, res, next) {
  const db = await getDatabase();
  if (!db) return res.status(503).json({ error: 'MongoDB is not configured or unavailable.' });
  req.db = db;
  return next();
}

async function requireUser(req, res, next) {
  const authorization = String(req.get('authorization') || '');
  const auth = initFirebase();
  if (auth && authorization.startsWith('Bearer ')) {
    try {
      req.user = await auth.verifyIdToken(authorization.slice(7));
      return next();
    } catch {
      return res.status(401).json({ error: 'Firebase token is invalid or expired.' });
    }
  }
  if (process.env.ALLOW_DEV_AUTH === 'true') {
    req.user = { uid: String(req.get('x-demo-user') || process.env.DEV_AUTH_UID || 'local-demo-user') };
    return next();
  }
  return res.status(503).json({ error: 'Firebase server authentication is not configured.' });
}

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function monitorAuthorized(req) {
  const expected = String(process.env.MONITOR_TOKEN || '').trim();
  const authorization = String(req.get('authorization') || '');
  const provided = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : String(req.get('x-monitor-token') || '').trim();
  if (!expected || !provided) return false;
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

function requireMonitorAuth(req, res, next) {
  if (!String(process.env.MONITOR_TOKEN || '').trim()) return res.status(503).json({ error: 'Monitoring token is not configured on the server.' });
  if (!monitorAuthorized(req)) return res.status(401).json({ error: 'Monitoring token is invalid.' });
  return next();
}

function cpuPercent() {
  const now = process.hrtime.bigint();
  const elapsedMicros = Number(now - cpuSample.at) / 1000;
  const used = process.cpuUsage(cpuSample.usage);
  cpuSample = { at: now, usage: process.cpuUsage() };
  if (!elapsedMicros) return 0;
  return Math.round(Math.min(999, ((used.user + used.system) / elapsedMicros) * 100));
}

function monitorSnapshot() {
  const memory = process.memoryUsage();
  const completed = Math.max(1, metrics.completed);
  return {
    service: 'lockom-host',
    startedAt: new Date(metrics.startedAt).toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    cpuPercent: cpuPercent(),
    cpuCores: os.cpus().length,
    memory: { rssMb: +(memory.rss / 1048576).toFixed(1), heapUsedMb: +(memory.heapUsed / 1048576).toFixed(1), heapTotalMb: +(memory.heapTotal / 1048576).toFixed(1) },
    requests: { received: metrics.requests, completed: metrics.completed, errors: metrics.errors, errorRate: +(metrics.errors / completed * 100).toFixed(2), averageLatencyMs: +(metrics.totalLatencyMs / completed).toFixed(1) },
    dependencies: { database: databaseState.db ? 'connected' : databaseState.error ? 'error' : 'not_configured', auth: initFirebase() ? 'firebase' : process.env.ALLOW_DEV_AUTH === 'true' ? 'development' : 'not_configured', maps: process.env.GOOGLE_MAPS_SERVER_KEY ? 'configured' : 'not_configured' },
    recent: metrics.recent.slice(0, 30)
  };
}

function publicFirebaseWebConfig() {
  const raw = String(process.env.FIREBASE_WEB_CONFIG || '').trim();
  if (!raw || raw === '{}') return null;
  try {
    const source = JSON.parse(raw);
    const allowed = ['apiKey', 'authDomain', 'projectId', 'appId', 'storageBucket', 'messagingSenderId', 'measurementId', 'databaseURL'];
    const config = Object.fromEntries(allowed.filter(key => typeof source[key] === 'string' && source[key]).map(key => [key, source[key]]));
    return config.apiKey && config.authDomain && config.projectId && config.appId ? config : null;
  } catch {
    return null;
  }
}

function cleanProfile(body, uid) {
  const age = Number(body.age);
  if (!Number.isInteger(age) || age < 18 || age > 99) throw new Error('Age must be an integer from 18 to 99.');
  if (body.adultConfirmed !== true) throw new Error('Adult confirmation is required.');
  return {
    uid,
    name: cleanText(body.name, 40),
    age,
    bio: cleanText(body.bio, 500),
    adultConfirmed: true,
    updatedAt: new Date()
  };
}

const featuredDrop = {
  _id: 'board-game-friday',
  title: 'Board-game night',
  schedule: 'Friday · 6–8 pm',
  prompt: 'What’s one game you’d teach someone over coffee?',
  venue: { id: 'paper-bean', name: 'The Paper & Bean', type: 'Cafe' },
  visibility: 'Only people who join this drop and accept a mutual chat can see your answer.',
  disappears: 'Answers disappear when this drop closes, after the scheduled session.',
  status: 'scheduled',
  closesAt: null,
  createdAt: new Date()
};

async function getFeaturedDrop(db) {
  await db.collection('drops').updateOne({ _id: featuredDrop._id }, { $setOnInsert: featuredDrop }, { upsert: true });
  return db.collection('drops').findOne({ _id: featuredDrop._id });
}

function publicDrop(drop, participant = null, counts = {}) {
  return {
    id: drop._id,
    title: drop.title,
    schedule: drop.schedule,
    prompt: drop.prompt,
    venue: drop.venue,
    visibility: drop.visibility,
    disappears: drop.disappears,
    status: drop.status,
    participant: participant ? {
      joinedAt: participant.joinedAt,
      answer: participant.answer || '',
      answeredAt: participant.answeredAt || null,
      consentAt: participant.consentAt || null
    } : null,
    counts
  };
}

async function findMatch(db, matchId, uid) {
  const match = await db.collection('matches').findOne({ _id: matchId, participants: uid });
  if (!match) return null;
  return match;
}

app.get('/api/health', async (req, res) => {
  const db = await getDatabase();
  res.json({
    service: 'lockom-api',
    database: db ? 'ok' : databaseState.error ? 'error' : 'not_configured',
    auth: initFirebase() ? 'firebase' : process.env.ALLOW_DEV_AUTH === 'true' ? 'development' : 'not_configured',
    maps: process.env.GOOGLE_MAPS_SERVER_KEY ? 'server_key_configured' : 'client_key_required'
  });
});

app.get('/api/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    sameOrigin: true,
    apiOrigin: '/',
    firebaseWebConfig: publicFirebaseWebConfig(),
    maps: { provider: 'server', enabled: Boolean(process.env.GOOGLE_MAPS_SERVER_KEY), clientKeyExposed: false }
  });
});

// Server-rendered Google map image. The Maps key stays on the host and is
// never sent to the browser; the client receives only the resulting image.
app.get('/api/maps/static', async (req, res) => {
  const key = String(process.env.GOOGLE_MAPS_SERVER_KEY || '').trim();
  if (!key) return res.status(503).json({ error: 'Server-side Maps lookup is not configured.' });
  const lat = Number(req.query.lat ?? 11.2588);
  const lng = Number(req.query.lng ?? 75.7804);
  const zoom = Math.min(20, Math.max(1, Number(req.query.zoom || 13)));
  const width = Math.min(640, Math.max(320, Number(req.query.width || 900)));
  const height = Math.min(640, Math.max(240, Number(req.query.height || 480)));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'A valid map center is required.' });
  }
  const params = new URLSearchParams({
    center: `${lat},${lng}`,
    zoom: String(Math.round(zoom)),
    size: `${Math.round(width)}x${Math.round(height)}`,
    scale: '2',
    maptype: 'roadmap',
    format: 'png32',
    language: 'en',
    region: 'in',
    key
  });
  if (String(req.query.marker || '') === '1') params.set('markers', `color:0x4d85d4|${lat},${lng}`);
  try {
    const response = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${params}`, { signal: AbortSignal.timeout(12000) });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.startsWith('image/')) {
      const details = (await response.text().catch(() => '')).slice(0, 240);
      return res.status(502).json({ error: 'Google Static Maps lookup failed.', details: details || null });
    }
    res.set({ 'Content-Type': contentType, 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff' });
    return res.send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    return res.status(502).json({ error: 'Google Static Maps is unavailable.', details: error.message });
  }
});

app.get('/api/monitor/summary', requireMonitorAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(monitorSnapshot());
});

app.get('/api/venues/nearby', requireUser, async (req, res) => {
  const key = String(process.env.GOOGLE_MAPS_SERVER_KEY || '').trim();
  if (!key) return res.status(503).json({ error: 'Server-side Maps lookup is not configured.' });
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radius = Math.min(Math.max(Number(req.query.radius || 1500), 100), 5000);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'A valid latitude and longitude are required.' });
  }
  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri'
      },
      body: JSON.stringify({
        includedTypes: ['cafe', 'restaurant', 'bakery'],
        maxResultCount: 20,
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } }
      }),
      signal: AbortSignal.timeout(12000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(502).json({ error: 'Google Places lookup failed.', details: payload.error?.message || null });
    return res.json({ venues: (payload.places || []).map(place => ({
      id: place.id,
      name: place.displayName?.text || 'Public venue',
      address: place.formattedAddress || '',
      location: place.location || null,
      mapsUrl: place.googleMapsUri || null
    })) });
  } catch (error) {
    return res.status(502).json({ error: 'Google Places lookup is unavailable.', details: error.message });
  }
});

app.get('/api/me', requireUser, requireDatabase, async (req, res) => {
  const profile = await req.db.collection('profiles').findOne({ uid: req.user.uid }, { projection: { _id: 0 } });
  res.json({ profile: profile || null });
});

app.patch('/api/me', requireUser, requireDatabase, async (req, res) => {
  try {
    const profile = cleanProfile(req.body, req.user.uid);
    await req.db.collection('profiles').updateOne({ uid: req.user.uid }, { $set: profile, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    res.json({ profile: { ...profile, _id: undefined } });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/drops/featured', requireDatabase, async (req, res) => {
  const drop = await getFeaturedDrop(req.db);
  const count = await req.db.collection('dropParticipants').countDocuments({ dropId: drop._id });
  res.json(publicDrop(drop, null, { joined: count }));
});

app.get('/api/drops/:dropId', requireUser, requireDatabase, async (req, res) => {
  const drop = await req.db.collection('drops').findOne({ _id: req.params.dropId });
  if (!drop) return res.status(404).json({ error: 'Drop not found.' });
  const participant = await req.db.collection('dropParticipants').findOne({ dropId: drop._id, uid: req.user.uid });
  const joined = await req.db.collection('dropParticipants').countDocuments({ dropId: drop._id });
  return res.json(publicDrop(drop, participant, { joined }));
});

app.post('/api/drops/:dropId/join', requireUser, requireDatabase, async (req, res) => {
  const drop = await req.db.collection('drops').findOne({ _id: req.params.dropId });
  if (!drop || drop.status !== 'scheduled') return res.status(404).json({ error: 'Drop is unavailable.' });
  await req.db.collection('dropParticipants').updateOne(
    { dropId: drop._id, uid: req.user.uid },
    { $setOnInsert: { _id: randomUUID(), dropId: drop._id, uid: req.user.uid, joinedAt: new Date(), answer: '', answeredAt: null, consentAt: null } },
    { upsert: true }
  );
  const participant = await req.db.collection('dropParticipants').findOne({ dropId: drop._id, uid: req.user.uid });
  const joined = await req.db.collection('dropParticipants').countDocuments({ dropId: drop._id });
  return res.json(publicDrop(drop, participant, { joined }));
});

app.post('/api/drops/:dropId/answer', requireUser, requireDatabase, async (req, res) => {
  const answer = cleanText(req.body.answer, 500);
  if (answer.length < 4) return res.status(400).json({ error: 'Answer must contain at least four characters.' });
  const participant = await req.db.collection('dropParticipants').findOne({ dropId: req.params.dropId, uid: req.user.uid });
  if (!participant) return res.status(409).json({ error: 'Join the drop before answering.' });
  await req.db.collection('dropParticipants').updateOne({ _id: participant._id }, { $set: { answer, answeredAt: new Date() } });
  return res.json({ saved: true, answerExpires: 'when the scheduled drop closes' });
});

app.post('/api/drops/:dropId/interest', requireUser, requireDatabase, async (req, res) => {
  const participant = await req.db.collection('dropParticipants').findOne({ dropId: req.params.dropId, uid: req.user.uid });
  if (!participant?.answer) return res.status(409).json({ error: 'Answer the drop before expressing interest.' });
  await req.db.collection('dropParticipants').updateOne({ _id: participant._id }, { $set: { consentAt: new Date() } });
  const other = await req.db.collection('dropParticipants').findOne({ dropId: req.params.dropId, uid: { $ne: req.user.uid }, answer: { $type: 'string', $ne: '' }, consentAt: { $ne: null } });
  if (!other) return res.json({ matched: false, message: 'Waiting for another participant to accept.' });
  const blocked = await req.db.collection('blocks').findOne({ $or: [
    { actorUid: req.user.uid, targetUid: other.uid },
    { actorUid: other.uid, targetUid: req.user.uid }
  ] });
  if (blocked) return res.json({ matched: false, message: 'A safety preference prevents this match.' });
  const participants = [req.user.uid, other.uid].sort();
  const matchId = `${req.params.dropId}:${participants.join(':')}`;
  await req.db.collection('matches').updateOne(
    { _id: matchId },
    { $setOnInsert: { _id: matchId, dropId: req.params.dropId, participants, participantA: participants[0], participantB: participants[1], prompt: (await req.db.collection('drops').findOne({ _id: req.params.dropId })).prompt, status: 'active', createdAt: new Date(), expiresAt: new Date(Date.now() + 86400000) } },
    { upsert: true }
  );
  return res.json({ matched: true, matchId });
});

app.get('/api/matches/:matchId', requireUser, requireDatabase, async (req, res) => {
  const match = await findMatch(req.db, req.params.matchId, req.user.uid);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  const messages = await req.db.collection('messages').find({ matchId: match._id }).sort({ createdAt: 1 }).limit(100).toArray();
  res.json({ match: { id: match._id, prompt: match.prompt, status: match.status, expiresAt: match.expiresAt }, messages: messages.map(x => ({ id: x._id, text: x.text, from: x.from, createdAt: x.createdAt })) });
});

app.post('/api/matches/:matchId/messages', requireUser, requireDatabase, async (req, res) => {
  const match = await findMatch(req.db, req.params.matchId, req.user.uid);
  const text = cleanText(req.body.text, 1000);
  if (!match || match.status !== 'active' || new Date(match.expiresAt) <= new Date()) return res.status(409).json({ error: 'Chat is unavailable.' });
  if (!text) return res.status(400).json({ error: 'Message text is required.' });
  const blocked = await req.db.collection('blocks').findOne({ $or: [{ actorUid: req.user.uid, targetUid: { $in: match.participants } }, { actorUid: { $in: match.participants }, targetUid: req.user.uid }] });
  if (blocked) return res.status(403).json({ error: 'Chat is unavailable because one participant is blocked.' });
  const message = { _id: randomUUID(), matchId: match._id, from: req.user.uid, text, createdAt: new Date() };
  await req.db.collection('messages').insertOne(message);
  res.status(201).json({ id: message._id, text: message.text, from: message.from, createdAt: message.createdAt });
});

app.post('/api/blocks/:targetUid', requireUser, requireDatabase, async (req, res) => {
  if (req.params.targetUid === req.user.uid) return res.status(400).json({ error: 'You cannot block yourself.' });
  await req.db.collection('blocks').updateOne({ actorUid: req.user.uid, targetUid: req.params.targetUid }, { $setOnInsert: { _id: randomUUID(), actorUid: req.user.uid, targetUid: req.params.targetUid, createdAt: new Date() } }, { upsert: true });
  res.status(201).json({ blocked: true });
});

app.delete('/api/blocks/:targetUid', requireUser, requireDatabase, async (req, res) => {
  await req.db.collection('blocks').deleteOne({ actorUid: req.user.uid, targetUid: req.params.targetUid });
  res.json({ blocked: false });
});

app.post('/api/reports', requireUser, requireDatabase, async (req, res) => {
  const targetUid = cleanText(req.body.targetUid, 120);
  const reason = cleanText(req.body.reason, 80);
  const details = cleanText(req.body.details, 500);
  if (!targetUid || !reason) return res.status(400).json({ error: 'Report target and reason are required.' });
  await req.db.collection('reports').insertOne({ _id: randomUUID(), actorUid: req.user.uid, targetUid, reason, details, status: 'open', createdAt: new Date() });
  res.status(201).json({ saved: true });
});

const distPath = path.resolve(__dirname, '../../dist');
app.get('/monitor', (req, res, next) => res.sendFile(monitorPagePath, error => error && next(error)));
app.use(express.static(distPath));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  return res.sendFile(path.join(distPath, 'index.html'), error => error && next(error));
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error(error);
  res.status(500).json({ error: 'Unexpected server error.' });
});

app.listen(port, host, () => {
  console.log(`Lockom host listening on http://localhost:${port}`);
  console.log(`MongoDB: ${process.env.MONGODB_URI ? 'configured' : 'not configured'}`);
  console.log(`Firebase: ${initFirebase() ? 'configured' : 'not configured'}`);
});
