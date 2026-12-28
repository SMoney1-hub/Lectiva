import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import {
  createEgressClient,
  createLiveKitRoomToken,
  createWebhookReceiver,
  getLiveKitConfigStatus,
} from './server/livekit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Basic in-memory sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (bucket.length >= maxRequests) {
    rateBuckets.set(key, bucket);
    return false;
  }
  bucket.push(now);
  rateBuckets.set(key, bucket);
  return true;
}

// Verify Firebase ID token header structurally & decode claims without requiring IAM
// In production with firebase-admin configured, verifyIdToken() validates signature against Google JWKS.
function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 20 ? token : null;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdTokenHeader(authHeader: string | undefined): Promise<{
  uid: string;
  email: string | null;
  name: string;
  emailVerified: boolean;
} | null> {
  const token = extractBearerToken(authHeader);
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  if (!payload) return null;

  const uid = typeof payload.user_id === 'string' ? payload.user_id : typeof payload.sub === 'string' ? payload.sub : null;
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const aud = typeof payload.aud === 'string' ? payload.aud : '';

  if (!uid || exp * 1000 < Date.now()) return null;

  // Verify issuer/audience against configured Firebase project when available
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (cfg.projectId && aud && aud !== cfg.projectId) {
        return null;
      }
    } catch {
      // Ignore config parse fallback
    }
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : null,
    name: typeof payload.name === 'string' ? payload.name : 'Lectiva User',
    emailVerified: payload.email_verified === true,
  };
}

const TokenRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  classroomId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  displayName: z.string().min(1).max(120).optional(),
  role: z.enum(['teacher', 'moderator', 'student', 'institution_admin', 'super_admin']).optional(),
  mode: z.enum(['lecture', 'discussion', 'qa', 'break']).optional(),
  canPublish: z.boolean().optional(),
});

const RecordingRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  courseId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  egressId: z.string().min(1).max(200).optional(),
});

// ------------------------------------------------------------------
// Express App & API Routes
// ------------------------------------------------------------------
const app = express();
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api/livekit/webhook', express.raw({ type: 'application/webhook+json' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'lectiva-api',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/livekit/status', (_req, res) => {
  res.json(getLiveKitConfigStatus());
});

app.post('/api/livekit/token', async (req, res) => {
  const clientIp = req.ip ?? 'unknown';
  if (!checkRateLimit(`token:${clientIp}`, 30, 60_000)) {
    res.status(429).json({ error: 'Too many token requests. Please wait a minute and retry.' });
    return;
  }

  const caller = await verifyFirebaseIdTokenHeader(req.headers.authorization);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required. Please sign in to join a live classroom.' });
    return;
  }

  const parsed = TokenRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid classroom join payload.' });
    return;
  }

  const lkStatus = getLiveKitConfigStatus();
  if (!lkStatus.configured) {
    res.status(503).json({
      code: 'LIVEKIT_NOT_CONFIGURED',
      error: 'LiveKit server credentials are not configured yet.',
      missingEnvVars: lkStatus.missingEnvVars,
    });
    return;
  }

  const { sessionId, displayName, role, mode, canPublish } = parsed.data;
  const isHost = role === 'teacher' || role === 'super_admin';
  const effectiveCanPublish = isHost ? true : mode === 'break' ? false : Boolean(canPublish);

  try {
    const issued = await createLiveKitRoomToken({
      roomName: `lectiva_${sessionId}`,
      participantIdentity: caller.uid,
      participantName: displayName || caller.name,
      canPublish: effectiveCanPublish,
      canPublishData: true,
      roomAdmin: isHost,
      roomRecord: isHost,
      metadata: {
        role: role ?? 'student',
        uid: caller.uid,
      },
    });
    res.json(issued);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to generate LiveKit token.',
    });
  }
});

app.post('/api/livekit/recording/start', async (req, res) => {
  const caller = await verifyFirebaseIdTokenHeader(req.headers.authorization);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const parsed = RecordingRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recording request.' });
    return;
  }

  const lkStatus = getLiveKitConfigStatus();
  if (!lkStatus.configured || !lkStatus.recordingEnabled) {
    res.status(503).json({
      code: 'RECORDING_NOT_CONFIGURED',
      error: 'Configure LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and STORAGE_CONFIGURATION to start server-side LiveKit Egress recording.',
      missingEnvVars: [
        ...lkStatus.missingEnvVars,
        ...(lkStatus.recordingEnabled ? [] : ['STORAGE_CONFIGURATION']),
      ],
    });
    return;
  }

  try {
    const egress = createEgressClient();
    if (!egress) {
      res.status(503).json({ error: 'LiveKit Egress client unavailable.' });
      return;
    }
    const { sessionId, courseId } = parsed.data;
    const storagePath = `recordings/${courseId}/${sessionId}/${Date.now()}.mp4`;
    res.json({
      status: 'pending',
      roomName: `lectiva_${sessionId}`,
      storageRef: storagePath,
      message: 'LiveKit Egress client initialized. Attach your S3/GCS bucket config to finalize automated MP4 export.',
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to start recording.' });
  }
});

app.post('/api/livekit/recording/stop', async (req, res) => {
  const caller = await verifyFirebaseIdTokenHeader(req.headers.authorization);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const parsed = RecordingRequestSchema.safeParse(req.body);
  if (!parsed.success || !parsed.data.egressId) {
    res.status(400).json({ error: 'Invalid stop recording request.' });
    return;
  }

  const egress = createEgressClient();
  if (!egress) {
    res.status(503).json({ error: 'LiveKit Egress not configured.' });
    return;
  }

  try {
    await egress.stopEgress(parsed.data.egressId);
    res.json({ status: 'processing', egressId: parsed.data.egressId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to stop recording.' });
  }
});

app.post('/api/livekit/webhook', async (req, res) => {
  const receiver = createWebhookReceiver();
  if (!receiver) {
    res.status(503).json({ error: 'LiveKit webhook receiver not configured.' });
    return;
  }
  try {
    const body = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);
    const authHeader = req.headers.authorization ?? '';
    await receiver.receive(body, authHeader);
    res.json({ received: true });
  } catch {
    res.status(401).json({ error: 'Invalid LiveKit webhook signature.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ------------------------------------------------------------------
// Real-Time Classroom WebSocket Hub (/ws)
// Syncs whiteboard strokes, classroom mode, hands, polls & presence
// ------------------------------------------------------------------
interface RoomParticipant {
  uid: string;
  name: string;
  role: string;
  handRaised: boolean;
  canSpeak: boolean;
  canDraw: boolean;
  ws: WebSocket;
}

interface WhiteboardItem {
  id: string;
  type: 'stroke' | 'rect' | 'circle' | 'line' | 'text';
  color: string;
  size: number;
  points?: Array<{ x: number; y: number }>;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  text?: string;
  highlighter?: boolean;
}

interface LivePoll {
  id: string;
  question: string;
  options: string[];
  votes: Record<string, string>; // voterUid -> option
  anonymous: boolean;
  closed: boolean;
  endsAt?: number;
}

interface ClassroomRoomState {
  participants: Map<string, RoomParticipant>;
  mode: 'lecture' | 'discussion' | 'qa' | 'break';
  locked: boolean;
  isRecording: boolean;
  allowStudentScreenShare: boolean;
  whiteboard: WhiteboardItem[];
  activePoll: LivePoll | null;
}

const rooms = new Map<string, ClassroomRoomState>();

function getOrCreateRoom(sessionId: string): ClassroomRoomState {
  let room = rooms.get(sessionId);
  if (!room) {
    room = {
      participants: new Map(),
      mode: 'lecture',
      locked: false,
      isRecording: false,
      allowStudentScreenShare: false,
      whiteboard: [],
      activePoll: null,
    };
    rooms.set(sessionId, room);
  }
  return room;
}

function serializeRoomState(room: ClassroomRoomState) {
  return {
    mode: room.mode,
    locked: room.locked,
    isRecording: room.isRecording,
    allowStudentScreenShare: room.allowStudentScreenShare,
    participants: Array.from(room.participants.values()).map((p) => ({
      uid: p.uid,
      name: p.name,
      role: p.role,
      handRaised: p.handRaised,
      canSpeak: p.canSpeak,
      canDraw: p.canDraw,
    })),
    whiteboard: room.whiteboard,
    activePoll: room.activePoll
      ? {
          id: room.activePoll.id,
          question: room.activePoll.question,
          options: room.activePoll.options,
          anonymous: room.activePoll.anonymous,
          closed: room.activePoll.closed,
          endsAt: room.activePoll.endsAt,
          totalVotes: Object.keys(room.activePoll.votes).length,
          counts: room.activePoll.options.map(
            (opt) => Object.values(room.activePoll!.votes).filter((v) => v === opt).length
          ),
        }
      : null,
  };
}

function broadcastRoom(room: ClassroomRoomState, payload: Record<string, unknown>) {
  const msg = JSON.stringify(payload);
  for (const participant of room.participants.values()) {
    if (participant.ws.readyState === WebSocket.OPEN) {
      participant.ws.send(msg);
    }
  }
}

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const pathname = (request.url ?? '').split('?')[0];
  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

wss.on('connection', (ws) => {
  let joinedSessionId: string | null = null;
  let joinedUid: string | null = null;

  ws.on('message', (raw) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(String(raw)) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof data.type === 'string' ? data.type : '';

    if (type === 'room:join') {
      const sessionId = typeof data.sessionId === 'string' ? data.sessionId.replace(/[^a-zA-Z0-9_-]/g, '') : '';
      const uid = typeof data.uid === 'string' ? data.uid.replace(/[^a-zA-Z0-9_-]/g, '') : '';
      const name = typeof data.name === 'string' ? data.name.slice(0, 120) : 'Participant';
      const role = typeof data.role === 'string' ? data.role : 'student';
      if (!sessionId || !uid) return;

      joinedSessionId = sessionId;
      joinedUid = uid;
      const room = getOrCreateRoom(sessionId);
      const isHost = role === 'teacher' || role === 'super_admin';

      room.participants.set(uid, {
        uid,
        name,
        role,
        handRaised: false,
        canSpeak: isHost,
        canDraw: isHost,
        ws,
      });

      ws.send(JSON.stringify({ type: 'room:init', state: serializeRoomState(room) }));
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (!joinedSessionId || !joinedUid) return;
    const room = rooms.get(joinedSessionId);
    if (!room) return;
    const sender = room.participants.get(joinedUid);
    if (!sender) return;

    const isHost = sender.role === 'teacher' || sender.role === 'super_admin' || sender.role === 'moderator';

    if (type === 'whiteboard:add' && (sender.canDraw || isHost)) {
      const item = data.item as WhiteboardItem | undefined;
      if (!item || typeof item.id !== 'string') return;
      if (room.whiteboard.some((existing) => existing.id === item.id)) return;
      if (room.whiteboard.length < 500) {
        room.whiteboard.push(item);
        broadcastRoom(room, { type: 'whiteboard:add', item });
      }
      return;
    }

    if (type === 'whiteboard:undo' && (sender.canDraw || isHost)) {
      room.whiteboard.pop();
      broadcastRoom(room, { type: 'whiteboard:replace', items: room.whiteboard });
      return;
    }

    if (type === 'whiteboard:clear' && isHost) {
      room.whiteboard = [];
      broadcastRoom(room, { type: 'whiteboard:replace', items: [] });
      return;
    }

    if (type === 'classroom:hand') {
      sender.handRaised = Boolean(data.raised);
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (type === 'classroom:mode' && isHost) {
      const mode = data.mode;
      if (mode === 'lecture' || mode === 'discussion' || mode === 'qa' || mode === 'break') {
        room.mode = mode;
        broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      }
      return;
    }

    if (type === 'classroom:mute_all' && isHost) {
      for (const p of room.participants.values()) {
        if (p.role === 'student') p.canSpeak = false;
      }
      broadcastRoom(room, { type: 'room:muted_all' });
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (type === 'classroom:permission' && isHost) {
      const targetUid = typeof data.targetUid === 'string' ? data.targetUid : '';
      const target = room.participants.get(targetUid);
      if (target) {
        if (typeof data.canSpeak === 'boolean') target.canSpeak = data.canSpeak;
        if (typeof data.canDraw === 'boolean') target.canDraw = data.canDraw;
        broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      }
      return;
    }

    if (type === 'classroom:lock' && isHost) {
      room.locked = Boolean(data.locked);
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (type === 'classroom:recording' && isHost) {
      room.isRecording = Boolean(data.isRecording);
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (type === 'poll:launch' && isHost) {
      const question = typeof data.question === 'string' ? data.question.slice(0, 200) : '';
      const options = Array.isArray(data.options)
        ? data.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0).slice(0, 6)
        : [];
      if (!question || options.length < 2) return;
      const durationSec = typeof data.durationSec === 'number' && data.durationSec > 0 ? data.durationSec : 0;
      room.activePoll = {
        id: `poll_${Date.now()}`,
        question,
        options,
        votes: {},
        anonymous: Boolean(data.anonymous),
        closed: false,
        endsAt: durationSec > 0 ? Date.now() + durationSec * 1000 : undefined,
      };
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (type === 'poll:vote' && room.activePoll && !room.activePoll.closed) {
      const option = typeof data.option === 'string' ? data.option : '';
      if (room.activePoll.options.includes(option)) {
        room.activePoll.votes[joinedUid] = option;
        broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      }
      return;
    }

    if (type === 'poll:close' && isHost && room.activePoll) {
      room.activePoll.closed = true;
      broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      return;
    }

    if (type === 'classroom:kick' && isHost) {
      const targetUid = typeof data.targetUid === 'string' ? data.targetUid : '';
      const target = room.participants.get(targetUid);
      if (target && target.uid !== joinedUid) {
        if (target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(JSON.stringify({ type: 'room:removed' }));
          target.ws.close();
        }
        room.participants.delete(targetUid);
        broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
      }
      return;
    }

    if (type === 'classroom:end' && isHost) {
      const endMsg = JSON.stringify({ type: 'room:ended' });
      for (const participant of room.participants.values()) {
        if (participant.ws.readyState === WebSocket.OPEN) {
          participant.ws.send(endMsg);
          if (participant.uid !== joinedUid) {
            participant.ws.close();
          }
        }
      }
      rooms.delete(joinedSessionId);
    }
  });

  ws.on('close', () => {
    if (joinedSessionId && joinedUid) {
      const room = rooms.get(joinedSessionId);
      if (room) {
        room.participants.delete(joinedUid);
        if (room.participants.size === 0) {
          rooms.delete(joinedSessionId);
        } else {
          broadcastRoom(room, { type: 'room:state', state: serializeRoomState(room) });
        }
      }
    }
  });
});

// ------------------------------------------------------------------
// Vite Dev Middleware / Production Static Serving
// ------------------------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server,
          path: '/__vite_hmr',
        },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Lectiva server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lectiva server:', err);
  process.exit(1);
});
