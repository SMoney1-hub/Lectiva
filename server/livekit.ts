import { AccessToken, EgressClient, WebhookReceiver } from 'livekit-server-sdk';

export interface LiveKitConfigStatus {
  configured: boolean;
  url: string | null;
  provider: 'livekit_cloud' | 'self_hosted' | 'unconfigured';
  maxParticipants: number;
  recordingEnabled: boolean;
  missingEnvVars: string[];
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
