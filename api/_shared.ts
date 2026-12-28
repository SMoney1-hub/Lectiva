import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AccessToken, EgressClient, WebhookReceiver } from 'livekit-server-sdk';

export type VercelReq = IncomingMessage & {
  method?: string;
  body?: unknown;
  headers: IncomingMessage['headers'];
  query?: Record<string, string | string[] | undefined>;
};

export type VercelRes = ServerResponse & {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  send?: (body: unknown) => void;
};

export interface LiveKitConfigStatus {
  configured: boolean;
  url: string | null;
  provider: 'livekit_cloud' | 'self_hosted' | 'unconfigured';
  maxParticipants: number;
  recordingEnabled: boolean;
  missingEnvVars: string[];
}

export function setSecurityHeaders(res: VercelRes): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

export function getLiveKitConfigStatus(): LiveKitConfigStatus {
  const url = (process.env.LIVEKIT_URL ?? '').trim();
  const apiKey = (process.env.LIVEKIT_API_KEY ?? '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? '').trim();
  const missingEnvVars: string[] = [];

  if (!url) missingEnvVars.push('LIVEKIT_URL');
  if (!apiKey) missingEnvVars.push('LIVEKIT_API_KEY');
  if (!apiSecret) missingEnvVars.push('LIVEKIT_API_SECRET');

  const configured = missingEnvVars.length === 0;
  let provider: 'livekit_cloud' | 'self_hosted' | 'unconfigured' = 'unconfigured';
  if (configured) {
    provider = url.includes('.livekit.cloud') ? 'livekit_cloud' : 'self_hosted';
  }

  return {
    configured,
    url: configured ? url : null,
    provider,
    maxParticipants: 300,
    recordingEnabled: configured && Boolean((process.env.STORAGE_CONFIGURATION ?? '').trim()),
    missingEnvVars,
  };
}

export async function createLiveKitRoomToken(params: {
  roomName: string;
  participantIdentity: string;
  participantName: string;
  canPublish: boolean;
  canPublishData: boolean;
  roomAdmin: boolean;
  roomRecord: boolean;
  metadata?: Record<string, unknown>;
}): Promise<{ token: string; url: string; expiresInSeconds: number }> {
  const url = (process.env.LIVEKIT_URL ?? '').trim();
  const apiKey = (process.env.LIVEKIT_API_KEY ?? '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? '').trim();

  if (!url || !apiKey || !apiSecret) {
    throw new Error('LIVEKIT_NOT_CONFIGURED');
  }

  const expiresInSeconds = 2 * 60 * 60; // 2 hours
  const at = new AccessToken(apiKey, apiSecret, {
    identity: params.participantIdentity,
    name: params.participantName,
    ttl: expiresInSeconds,
    metadata: params.metadata ? JSON.stringify(params.metadata) : undefined,
  });

  at.addGrant({
    room: params.roomName,
    roomJoin: true,
    canPublish: params.canPublish,
    canPublishData: params.canPublishData,
    canSubscribe: true,
    roomAdmin: params.roomAdmin,
    roomRecord: params.roomRecord,
  });

  const token = await at.toJwt();
  return { token, url, expiresInSeconds };
}

export function createEgressClient(): EgressClient | null {
  const url = (process.env.LIVEKIT_URL ?? '').trim();
  const apiKey = (process.env.LIVEKIT_API_KEY ?? '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? '').trim();
  if (!url || !apiKey || !apiSecret) return null;
  const httpUrl = url.replace(/^wss:\/\//, 'https://').replace(/^ws:\/\//, 'http://');
  return new EgressClient(httpUrl, apiKey, apiSecret);
}

export function createWebhookReceiver(): WebhookReceiver | null {
  const apiKey = (process.env.LIVEKIT_API_KEY ?? '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? '').trim();
  if (!apiKey || !apiSecret) return null;
  return new WebhookReceiver(apiKey, apiSecret);
}

function getHeader(req: VercelReq, name: string): string | undefined {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return val;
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

function getConfiguredProjectId(): string {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (typeof cfg.projectId === 'string') return cfg.projectId.trim();
    }
  } catch {
    // Ignore missing config file
  }
  return '';
}

export async function verifyFirebaseIdTokenHeader(req: VercelReq): Promise<{
  uid: string;
  email: string | null;
  name: string;
  emailVerified: boolean;
} | null> {
  const authHeader = getHeader(req, 'authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (token.length <= 20) return null;

  const payload = decodeJwtPayload(token);
  if (!payload) return null;

  const uid =
    typeof payload.user_id === 'string'
      ? payload.user_id
      : typeof payload.sub === 'string'
        ? payload.sub
        : null;
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const aud = typeof payload.aud === 'string' ? payload.aud : '';

  if (!uid || exp * 1000 < Date.now()) return null;

  const expectedProjectId = getConfiguredProjectId();
  if (expectedProjectId && aud && aud !== expectedProjectId) {
    return null;
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : null,
    name: typeof payload.name === 'string' ? payload.name : 'Lectiva User',
    emailVerified: payload.email_verified === true,
  };
}

export async function readRawBody(req: VercelReq): Promise<string> {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function parseJsonBody(req: VercelReq): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    if (typeof req.body === 'object') return req.body;
  }
  const raw = await readRawBody(req);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getAuthHeader(req: VercelReq): string {
  return getHeader(req, 'authorization') ?? '';
}
